import cp from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { setTimeout as sleep } from 'node:timers/promises'
import { chromium } from 'playwright'

const BENCH = path.dirname( fileURLToPath( import.meta.url ) )
const ROOT = path.resolve( BENCH, '../../..' )
const MOL = path.join( ROOT, 'mol' )
const REPORT = path.join( BENCH, 'report' )
const LOGS = path.join( REPORT, 'logs' )

const PORT = 9080
const TARGET_URL = `http://localhost:${ PORT }/mol/app/docs/`
const AUDIT_PATH = 'mol/app/docs/-/web.audit.js'
const TIMEOUT = 120_000

const VIEW = 'mol/view/view/view.tsx'
const STRING = 'mol/string/string.view.ts'
const DEMO = 'mol/string/demo/demo.view.ts'

const DEPTHS = [
	{ id: 'worst', file: VIEW, view: '$mol_view' },
	{ id: 'medium', file: STRING, view: '$mol_string' },
	{ id: 'best', file: DEMO, view: '$mol_string_demo' },
]

const ALL_FILES = [
	VIEW,
	STRING,
	DEMO,
	'mol/button/button.view.ts',
	'mol/check/check.view.ts',
	'mol/link/link.view.ts',
	'mol/app/demo/demo.view.ts',
	'mol/expander/expander.view.ts',
	'mol/switch/switch.view.ts',
	'mol/tag/tree/tree.view.ts',
	'mol/text/text/text.view.ts',
	'mol/calendar/calendar.view.ts',
]

const CASES = [
	{ id: 'cold', scenario: 'cold' },
	... DEPTHS.flatMap( depth => [
		{
			id: `${ depth.id }-${ depth.view }-whitespace`,
			scenario: 'warm-partial',
			files: [ depth.file ],
			mutate: () => mutate_whitespace( [ depth.file ] ),
		},
		{
			id: `${ depth.id }-${ depth.view }-type`,
			scenario: 'warm-partial',
			files: [ depth.file ],
			mutate: () => mutate_type_break( depth.file ),
		},
	] ),
	{
		id: 'all-at-once',
		scenario: 'warm-all',
		files: ALL_FILES,
		mutate: () => mutate_whitespace( ALL_FILES ),
	},
]
const CASE_IDS = CASES.map( item => item.id )

function parse_cases( argv ) {
	const args = argv.slice( 2 )
	if( args.includes( '--list' ) ) {
		console.log( CASE_IDS.join( '\n' ) )
		return null
	}

	const selected = []
	for( let i = 0; i < args.length; i ++ ) {
		const arg = args[ i ]
		if( arg === '--case' || arg === '-c' ) {
			const value = args[ ++ i ]
			if( !value ) throw new Error( `${ arg } requires a case name` )
			selected.push( ... value.split( ',' ) )
		} else if( arg.startsWith( '--case=' ) ) {
			selected.push( ... arg.slice( '--case='.length ).split( ',' ) )
		} else if( arg.startsWith( '-' ) ) {
			throw new Error( `unknown option: ${ arg }` )
		} else {
			selected.push( ... arg.split( ',' ) )
		}
	}

	const names = selected.map( name => name.trim() ).filter( Boolean )
	if( !names.length ) return { selected: new Set( CASE_IDS ), explicit: false }

	const normalize = name => name.toLowerCase().replace( /\$[A-Za-z0-9_]+/g, '' )
	const resolve = input => {
		const exact = CASE_IDS.find( id => id === input )
		if( exact ) return exact

		const normalized = normalize( input )
		const byNorm = CASE_IDS.filter( id => normalize( id ) === normalized )
		if( byNorm.length === 1 ) return byNorm[ 0 ]
		if( byNorm.length > 1 ) throw new Error( `ambiguous case: ${ input } -> ${ byNorm.join( ', ' ) }` )

		const byPrefix = CASE_IDS.filter( id => normalize( id ).startsWith( normalized ) )
		if( byPrefix.length === 1 ) return byPrefix[ 0 ]
		if( byPrefix.length > 1 ) throw new Error( `ambiguous case: ${ input } -> ${ byPrefix.join( ', ' ) }` )

		throw new Error( `unknown case: ${ input }\navailable: ${ CASE_IDS.join( ', ' ) }` )
	}

	return { selected: new Set( names.map( resolve ) ), explicit: true }
}

function apply_cases( selected ) {
	for( const item of CASES ) {
		if( !selected.has( item.id ) ) continue
		if( item.id === 'cold' ) {
			console.log( '[bench] cold: no source changes' )
			continue
		}
		item.mutate()
		console.log( `[bench] applied ${ item.id }: ${ item.files.join( ', ' ) }` )
	}
}

const BUILDERS = [
	{ id: 'builder2', args: [ 'mol/build2/start/-/node.js' ] },
	{ id: 'builder1', args: [ 'mol/build/-/node.js' ] },
	{ id: 'mam', args: [ 'node_modules/mam/mol/build/bin' ] },
]

let active_server = null
let active_browser = null

function build_builders() {
	console.log( '[bench] build builders' )
	const res = cp.spawnSync(
		'npm',
		[ 'exec', 'mam', 'mol/build2/start', 'mol/build' ],
		{
			cwd: ROOT,
			env: { ... process.env, MAM_PULL_DISABLED: '1' },
			encoding: 'utf8',
		},
	)
	if( res.status !== 0 ) throw new Error( `build builders failed: ${ res.status }\n${ res.stderr }\n${ res.stdout }` )
}

function start_server( builder, log_file ) {
	const started_at = Date.now()
	const fd = fs.openSync( log_file, 'a' )
	const child = cp.spawn( 'node', builder.args, {
		cwd: ROOT,
		detached: true,
		env: {
			... process.env,
			MAM_PULL_DISABLED: '1',
			MAM_BUILD_SERVER_PORT: String( PORT ),
		},
		stdio: [ 'pipe', fd, fd ],
	} )
	fs.closeSync( fd )
	const exit = new Promise( resolve => child.once( 'exit', resolve ) )
	child.on( 'error', error => console.error( `[${ builder.id }] spawn error:`, error ) )
	const server = { builder, child, pid: child.pid, started_at, log_file, exit }
	active_server = server
	return server
}

function port_open() {
	return new Promise( resolve => {
		const socket = net.connect( { port: PORT, host: '127.0.0.1' } )
		let done = false
		const finish = open => {
			if( done ) return
			done = true
			socket.destroy()
			resolve( open )
		}
		socket.setTimeout( 500 )
		socket.once( 'connect', () => finish( true ) )
		socket.once( 'timeout', () => finish( false ) )
		socket.once( 'error', () => finish( false ) )
	} )
}

async function stop_server( server ) {
	if( !server ) return
	if( server.stopping ) return server.stopping
	server.stopping = ( async () => {
		const pid = server.pid
		if( pid ) {
			try { process.kill( -pid, 'SIGTERM' ) } catch {}
			try { process.kill( pid, 'SIGTERM' ) } catch {}
			const timer = setTimeout( () => {
				try { process.kill( -pid, 'SIGKILL' ) } catch {}
				try { process.kill( pid, 'SIGKILL' ) } catch {}
			}, 3000 )
			await server.exit
			clearTimeout( timer )
		}
		const deadline = Date.now() + 10_000
		while( Date.now() < deadline && await port_open() ) await sleep( 50 )
		if( active_server === server ) active_server = null
	} )()
	return server.stopping
}

function listener_pids() {
	const inodes = new Set()
	for( const file of [ '/proc/net/tcp', '/proc/net/tcp6' ] ) {
		let lines = []
		try { lines = fs.readFileSync( file, 'utf8' ).split( '\n' ).slice( 1 ) } catch { continue }
		for( const line of lines ) {
			const parts = line.trim().split( /\s+/ )
			if( parts.length < 10 || parts[ 3 ] !== '0A' ) continue
			const port = parseInt( parts[ 1 ].split( ':' )[ 1 ], 16 )
			if( port === PORT ) inodes.add( parts[ 9 ] )
		}
	}

	if( !inodes.size ) return []
	const pids = new Set()
	let entries = []
	try { entries = fs.readdirSync( '/proc' ) } catch { return [] }
	for( const entry of entries ) {
		if( !/^\d+$/.test( entry ) ) continue
		let fds = []
		try { fds = fs.readdirSync( `/proc/${ entry }/fd` ) } catch { continue }
		for( const fd of fds ) {
			try {
				const link = fs.readlinkSync( `/proc/${ entry }/fd/${ fd }` )
				const match = link.match( /^socket:\[(\d+)\]$/ )
				if( match && inodes.has( match[ 1 ] ) ) {
					pids.add( Number( entry ) )
					break
				}
			} catch {}
		}
	}
	return [ ... pids ]
}

async function clear_port() {
	if( !( await port_open() ) ) return
	console.log( `[bench] port ${ PORT } is busy, stopping old process` )

	let pids = listener_pids()

	for( const pid of pids ) {
		try { process.kill( -pid, 'SIGTERM' ) } catch {}
		try { process.kill( pid, 'SIGTERM' ) } catch {}
	}

	let deadline = Date.now() + 3000
	while( Date.now() < deadline && await port_open() ) await sleep( 50 )

	if( await port_open() ) {
		for( const pid of pids ) {
			try { process.kill( -pid, 'SIGKILL' ) } catch {}
			try { process.kill( pid, 'SIGKILL' ) } catch {}
		}
		deadline = Date.now() + 5000
		while( Date.now() < deadline && await port_open() ) await sleep( 50 )
	}

	if( await port_open() ) throw new Error( `port ${ PORT } is still in use` )
}

function parse_fields( line ) {
	const m = line.match( /^\t([A-Za-z_]+) (.*)$/ )
	if( !m ) return null
	const value = m[ 2 ].startsWith( '\\' ) ? m[ 2 ].slice( 1 ) : m[ 2 ]
	return [ m[ 1 ], value ]
}

function parse_log( log_file ) {
	let text = ''
	try { text = fs.readFileSync( log_file, 'utf8' ) } catch { return [] }

	const lines = text.split( /\r?\n/ )
	const blocks = []

	for( let i = 0 ; i < lines.length ; i++ ) {
		const line = lines[ i ]
		if( !line.trim() || line.startsWith( '\t' ) ) continue
		const kind = line.trim()
		if( !/^(rise|done|fail|come)$/.test( kind ) ) continue

		const fields = {}
		let j = i + 1
		while( j < lines.length && lines[ j ].startsWith( '\t' ) ) {
			const pair = parse_fields( lines[ j ] )
			if( pair && !( pair[ 0 ] in fields ) ) fields[ pair[ 0 ] ] = pair[ 1 ]
			j++
		}
		blocks.push( { kind, fields } )
		i = j - 1
	}

	return blocks
}

function block_time( block ) {
	const time = Date.parse( block.fields.time ?? '' )
	return Number.isFinite( time ) ? time : NaN
}

function is_audit_built( block ) {
	return block.kind === 'done'
		&& block.fields.message === 'Built'
		&& block.fields.path === AUDIT_PATH
}

function is_diag_done( block ) {
	return block.kind === 'done'
		&& block.fields.message === 'Done'
		&& ( block.fields.place ?? '' ).includes( 'diag_task()' )
}

function parse_number( value ) {
	const m = String( value ?? '' ).match( /-?\d+/ )
	return m ? Number( m[ 0 ] ) : null
}

async function wait_audit( log_file, since_ms, timeout = TIMEOUT, server = null ) {
	const deadline = Date.now() + timeout
	while( Date.now() < deadline ) {
		if( server && ( server.child.exitCode !== null || server.child.signalCode !== null ) ) {
			throw new Error( `server exited (${ server.child.exitCode ?? server.child.signalCode }) while waiting Built ${ AUDIT_PATH }` )
		}
		const blocks = parse_log( log_file )
		for( let i = 0 ; i < blocks.length ; i++ ) {
			const block = blocks[ i ]
			if( !is_audit_built( block ) ) continue
			const at = block_time( block )
			if( at < since_ms ) continue
			return { block, index: i, blocks, at }
		}
		await sleep( 25 )
	}
	throw new Error( `timeout waiting Built ${ AUDIT_PATH }` )
}

function last_diag_done_before( blocks, audit_index, since_ms ) {
	for( let i = audit_index - 1 ; i >= 0 ; i-- ) {
		const block = blocks[ i ]
		if( !is_diag_done( block ) ) continue
		const at = block_time( block )
		if( Number.isFinite( at ) && at < since_ms ) return null
		return block
	}
	return null
}

function mutate_whitespace( files ) {
	for( const rel of files ) {
		const file = path.join( ROOT, rel )
		const source = fs.readFileSync( file, 'utf8' )
		const lines = source.split( '\n' )
		let index = Math.floor( lines.length / 2 )
		while( index < lines.length - 1 && lines[ index ].trim() === '' ) index++
		if( index >= lines.length ) index = Math.floor( lines.length / 2 )
		lines[ index ] += ' '
		fs.writeFileSync( file, lines.join( '\n' ) )
	}
}

function mutate_type_break( rel ) {
	const file = path.join( ROOT, rel )
	const source = fs.readFileSync( file, 'utf8' )
	const close = source.lastIndexOf( '}' )
	if( close < 0 ) throw new Error( `no closing brace in ${ rel }` )
	const changed = source.slice( 0, close )
		+ `\n\tconst $mol_bench_type_error: number = 'type-error'\n`
		+ source.slice( close )
	fs.writeFileSync( file, changed )
}

function restore_files( files ) {
	const rels = files.map( rel => path.relative( MOL, path.join( ROOT, rel ) ) )
	const res = cp.spawnSync( 'git', [ '-C', MOL, 'checkout', '--', ... rels ], { encoding: 'utf8' } )
	if( res.status !== 0 ) throw new Error( `git checkout failed:\n${ res.stderr || res.stdout }` )
}

function process_memory_kb( root_pid ) {
	if( !root_pid ) return { total: 0, tsc: 0 }

	const children = new Map()
	const cmdlines = new Map()
	let entries = []
	try { entries = fs.readdirSync( '/proc' ) } catch { return { total: 0, tsc: 0 } }

	for( const entry of entries ) {
		if( !/^\d+$/.test( entry ) ) continue
		try {
			const stat = fs.readFileSync( `/proc/${ entry }/stat`, 'utf8' )
			const close = stat.lastIndexOf( ')' )
			if( close < 0 ) continue
			const rest = stat.slice( close + 2 ).split( ' ' )
			const ppid = Number( rest[ 1 ] )
			const pid = Number( entry )
			const list = children.get( ppid ) ?? []
			list.push( pid )
			children.set( ppid, list )
			try {
				cmdlines.set( pid, fs.readFileSync( `/proc/${ entry }/cmdline`, 'utf8' ).replace( /\0/g, ' ' ) )
			} catch {}
		} catch {}
	}

	const seen = new Set()
	let total = 0
	let tsc = 0

	const visit = pid => {
		if( seen.has( pid ) ) return
		seen.add( pid )
		try {
			const status = fs.readFileSync( `/proc/${ pid }/status`, 'utf8' )
			const match = status.match( /^VmRSS:\s+(\d+)\s+kB/m )
			if( match ) {
				const kb = Number( match[ 1 ] )
				total += kb
				const cmd = cmdlines.get( pid ) ?? ''
				if( /typescript7|\btsc\b|tsgo/i.test( cmd ) ) tsc += kb
			}
		} catch {}
		for( const child of children.get( pid ) ?? [] ) visit( child )
	}

	visit( root_pid )
	return { total, tsc }
}

function memory_mb( server ) {
	const kb = process_memory_kb( server.pid )
	return {
		memory_mb: Number( ( kb.total / 1024 ).toFixed( 1 ) ),
		tsc_mb: Number( ( kb.tsc / 1024 ).toFixed( 1 ) ),
	}
}

async function goto_target( page ) {
	const deadline = Date.now() + TIMEOUT
	let last_error = null
	while( Date.now() < deadline ) {
		try {
			await page.goto( TARGET_URL, { waitUntil: 'domcontentloaded', timeout: 5000 } )
			return
		} catch( error ) {
			last_error = error
			await sleep( 200 )
		}
	}
	throw last_error ?? new Error( 'timeout opening target page' )
}

async function measure_case( builder, server, log_file, scenario, case_name, files, mutate ) {
	const started_at = Date.now()
	mutate()
	const audit = await wait_audit( log_file, started_at, TIMEOUT, server )
	const diag = last_diag_done_before( audit.blocks, audit.index, started_at )
	const result = {
		builder: builder.id,
		scenario,
		case: case_name,
		total_ms: audit.at - started_at,
		check_ms: diag ? parse_number( diag.fields.overall_duration ) : null,
		log_file,
	}

	const restore_at = Date.now()
	restore_files( files )
	await wait_audit( log_file, restore_at, TIMEOUT, server )

	return result
}

async function run_builder( builder, browser, log_file, selected ) {
	const results = []
	const cold_selected = selected.has( 'cold' )
	const warm_cases = CASES.filter( item => item.scenario !== 'cold' && selected.has( item.id ) )
	let memory = null

	if( cold_selected ) {
		const cold_context = await browser.newContext( { viewport: { width: 1024, height: 768 } } )
		const cold_page = await cold_context.newPage()
		await clear_port()
		const cold_server = start_server( builder, log_file )
		try {
			await goto_target( cold_page )
			const audit = await wait_audit( log_file, cold_server.started_at, TIMEOUT, cold_server )
			const diag = last_diag_done_before( audit.blocks, audit.index, cold_server.started_at )
			results.push( {
				builder: builder.id,
				scenario: 'cold',
				case: 'cold',
				total_ms: audit.at - cold_server.started_at,
				check_ms: diag ? parse_number( diag.fields.overall_duration ) : null,
				log_file,
			} )
			if( !warm_cases.length ) memory = memory_mb( cold_server )
		} finally {
			try { await cold_context.close() } catch {}
			await stop_server( cold_server )
		}
	}

	if( warm_cases.length ) {
		const context = await browser.newContext( { viewport: { width: 1024, height: 768 } } )
		const page = await context.newPage()
		await clear_port()
		const server = start_server( builder, log_file )
		try {
			await goto_target( page )
			await wait_audit( log_file, server.started_at, TIMEOUT, server )

			for( const item of warm_cases ) {
				results.push( await measure_case(
					builder,
					server,
					log_file,
					item.scenario,
					item.id,
					item.files,
					item.mutate,
				) )
			}

			memory = memory_mb( server )
		} finally {
			try { await context.close() } catch {}
			await stop_server( server )
		}
	}

	return { results, memory }
}

function render_markdown( results, memories ) {
	const by_case = new Map()
	for( const row of results ) {
		if( !by_case.has( row.case ) ) by_case.set( row.case, {} )
		by_case.get( row.case )[ row.builder ] = row
	}

	const cell = ( row, key ) => {
		if( !row ) return '—'
		const value = row[ key ]
		return value ?? '—'
	}

	const lines = [
		'| case | b1 | b1 check | b2 | b2 check | mam | faster |',
		'| --- | ---: | ---: | ---: | ---: | ---: | --- |',
	]
	for( const [ name, rows ] of by_case ) {
		const b1 = rows.builder1
		const b2 = rows.builder2
		const mam = rows.mam
		const candidates = [
			[ 'b1', b1?.total_ms ],
			[ 'b2', b2?.total_ms ],
			[ 'mam', mam?.total_ms ],
		].filter( ( [ , ms ] ) => Number.isFinite( ms ) )
		const best = candidates.length ? Math.min( ... candidates.map( ( [ , ms ] ) => ms ) ) : null
		const winners = candidates.filter( ( [ , ms ] ) => ms === best ).map( ( [ name ] ) => name )
		const faster = winners.length ? winners.join( ' = ' ) : '—'
		lines.push(
			`| ${ name } | ${ cell( b1, 'total_ms' ) } | ${ cell( b1, 'check_ms' ) } | ${ cell( b2, 'total_ms' ) } | ${ cell( b2, 'check_ms' ) } | ${ cell( mam, 'total_ms' ) } | ${ faster } |`,
		)
	}

	lines.push(
		'',
		'| builder | total_mb |',
		'| --- | ---: |',
	)
	for( const [ id, label ] of [ [ 'builder1', 'b1' ], [ 'builder2', 'b2' ], [ 'mam', 'mam' ] ] ) {
		const memory = memories[ id ]
		const total = memory
			? Number( ( memory.memory_mb + memory.tsc_mb ).toFixed( 1 ) )
			: '—'
		lines.push( `| ${ label } | ${ total } |` )
	}

	return lines.join( '\n' )
}

async function main() {
	const parsed = parse_cases( process.argv )
	if( !parsed ) return
	if( parsed.explicit ) {
		apply_cases( parsed.selected )
		return
	}
	const selected = parsed.selected

	fs.mkdirSync( LOGS, { recursive: true } )
	build_builders()

	const executablePath = [ '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome' ]
		.find( file => fs.existsSync( file ) )
	const browser = await chromium.launch( {
		...( executablePath ? { executablePath } : {} ),
		headless: true,
		args: [ '--no-sandbox', '--disable-dev-shm-usage' ],
	} )
	active_browser = browser

	const results = []
	const memories = {}

	try {
		for( const builder of BUILDERS ) {
			const log_file = path.join( LOGS, `${ builder.id }.log` )
			fs.writeFileSync( log_file, '' )
			console.log( `[bench] ${ builder.id }: log ${ log_file }` )
			const measured = await run_builder( builder, browser, log_file, selected )
			results.push( ... measured.results )
			memories[ builder.id ] = measured.memory
			console.log( `[bench] ${ builder.id }: memory ${ measured.memory.memory_mb } MB (tsc ${ measured.memory.tsc_mb } MB)` )
		}
	} finally {
		try { await browser.close() } catch {}
		active_browser = null
	}

	fs.writeFileSync(
		path.join( REPORT, 'results.json' ),
		JSON.stringify( { results, memories }, null, 2 ),
	)
	const markdown = render_markdown( results, memories )
	fs.writeFileSync( path.join( REPORT, 'results.md' ), markdown + '\n' )
	console.log( `\n${ markdown }` )
}

async function shutdown( signal ) {
	console.error( `[bench] ${ signal }, stopping server` )
	try { if( active_server ) await stop_server( active_server ) } catch {}
	try { if( active_browser ) await active_browser.close() } catch {}
	process.exit( signal === 'SIGINT' ? 130 : 143 )
}

process.once( 'SIGINT', () => shutdown( 'SIGINT' ) )
process.once( 'SIGTERM', () => shutdown( 'SIGTERM' ) )

main().catch( async error => {
	console.error( '[bench] failed:', error )
	try { if( active_server ) await stop_server( active_server ) } catch {}
	try { if( active_browser ) await active_browser.close() } catch {}
	process.exitCode = 1
} )
