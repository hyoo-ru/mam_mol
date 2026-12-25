namespace $ {

	type $mol_build_checker_lsp_message = {
		jsonrpc?: string
		id?: number | string
		method?: string
		params?: unknown
		result?: unknown
		error?: {
			code?: number
			message?: string
		}
	}

	/**
	 * Долгоживущий LSP-процесс TypeScript 7.
	 *
	 * Запускает `tsc --lsp --stdio`, проходит LSP-инициализацию,
	 * запрашивает `custom/initializeAPISession` и отдаёт путь к API-пайпу.
	 * По этому пайпу воркер подключается к тому же процессу через `API.fromLSPConnection`.
	 *
	 * @example
	 * const lsp = this.$.$mol_build_checker_lsp.make({ root: () => '/app' })
	 * const pipe = lsp.pipe() // '/tmp/typescript-api-123/socket'
	 */
	export class $mol_build_checker_lsp extends $mol_object {

		root() { return '.' }

		protected buffer: Buffer = Buffer.alloc(0)
		protected next_id = 1

		protected pending = new Map< number, $mol_promise<unknown>>()

		tsc_path() {
			return this.$.$mol_file.absolute(this.root()).resolve('node_modules/typescript7/bin/tsc').path()
		}

		protected root_uri() {
			const url = new URL('file:')
			url.pathname = this.root()
			return url.href
		}

		@ $mol_mem
		protected restarts(reset?: null): number {
			return 1 + ($mol_wire_probe(() => this.restarts()) ?? -1)
		}

		protected restart_timer: null | ReturnType<typeof setTimeout> = null

		override destructor() {
			this.restart_timer && clearTimeout(this.restart_timer)
		}

		exec_path() {
			return process.execPath
		}

		@ $mol_mem
		protected process(reset?: null) {
			this.restarts()
			const root = this.root()
			const bin = this.tsc_path()

			const args = [ bin, '--lsp', '--stdio' ]

			const log_object = {
				place: `${this}.process()`,
				message: 'Run',
				args,
				root ,
			}
			
			this.$.$mol_log3_rise(log_object)

			const sub = this.$.$mol_run_spawn(
				this.exec_path(),
				args,
				{
					cwd: root,
					env: this.$.$mol_env(),
					stdio: [ 'pipe', 'pipe', 'inherit' ],
				},
			)

			if (!sub.stdin || !sub.stdout) {
				sub.kill('SIGKILL')
				throw new Error('LSP stdio unavailable', { cause: { bin, root } })
			}

			const destructor = () => {
				this.fail()
				sub.stdin?.end()
				sub.kill('SIGKILL')
			}

			const instance = { sub, dead: false, destructor }

			sub.stdout.on('data', chunk => instance.dead ? null : this.handle_buffer(chunk))
			sub.on('exit', ( code, signal ) => instance.dead ? null : this.fail(new Error('LSP error exit', { cause: { bin, root, code, signal }})))
			sub.on('error', error => instance.dead ? null : this.fail(error))

			return instance
		}

		protected fail(error?: Error) {
			error && this.$.$mol_fail_log(error)

			const prev = $mol_wire_probe(() => this.process())
			if ( ! prev || prev.dead ) return

			prev.dead = true

			this.buffer = Buffer.alloc(0)

			const promise_error = error ?? new Error('LSP normal exit', { cause: { bin: this.tsc_path(), root: this.root() } })
			for (const waiter of this.pending.values()) waiter.fail(promise_error)
			this.pending.clear()
			if (! error) return

			this.restart_timer = setTimeout(() => this.restarts(null), this.restart_timeout())
		}

		restart_timeout() { return 2000 }

		protected handle_buffer(chunk: Buffer) {
			this.buffer = this.buffer.length
				? Buffer.concat([ this.buffer, chunk ])
				: chunk

			for (;;) {
				const header_end = this.buffer.indexOf('\r\n\r\n')
				if (header_end < 0) return

				const body_start = header_end + 4

				const header = this.buffer.subarray(0, header_end).toString('ascii')
				const match = /Content-Length:\s*(\d+)/i.exec(header)?.[1]
				const length = match ? Number(match) : null
				if (!length) {
					this.buffer = this.buffer.subarray(body_start)
					continue
				}

				if (this.buffer.length < body_start + length) return

				const body = this.buffer.subarray(body_start, body_start + length).toString('utf8')
				this.buffer = this.buffer.subarray(body_start + length)

				let message: undefined | $mol_build_checker_lsp_message

				try {
					message = JSON.parse(body)
				} catch (e) {
					this.fail(new $mol_error_mix('LSP message parse fail', { ts_paths: this.tsc_path(), root: this.root() }, e as Error))
					return
				}

				try {
					message && this.handle(message)
				} catch (e) {
					this.$.$mol_fail_log(e)
				}
			}
		}

		message_result(message: $mol_build_checker_lsp_message) {
			if (message.method === 'workspace/configuration') {
				// https://microsoft.github.io/language-server-protocol/specifications/lsp/3.17/specification/#workspace_configuration
				// Ответ — массив длины params.items; null означает настройки по умолчанию.
				const params = message.params as { items?: unknown[] }
				return (params?.items ?? []).map(() => null)
			}
			return null
		}

		protected handle(message: $mol_build_checker_lsp_message) {
			if (typeof message.method === 'string') {
				if (message.id === undefined) return
				this.send(message.id, undefined, this.message_result(message))
				return
			}

			if (typeof message.id !== 'number') return

			const waiter = this.pending.get(message.id)
			if (!waiter) return

			this.pending.delete(message.id)

			if (message.error) {
				waiter.fail(new Error(message.error.message ?? 'LSP message error', { cause: message }))
			} else {
				waiter.done(message.result)
			}
		}

		protected send(id: number | string | undefined, method: string | undefined, params: unknown = {}) {
			const process = this.process()
			if (process.dead || ! process.sub.stdin) return
	
			const data = {
				jsonrpc: '2.0',
				id,
				method,
				params: method ? params : undefined,
				result: method ? undefined : params,
			}

			const body = Buffer.from(JSON.stringify(data), 'utf8')
			const header = Buffer.from(`Content-Length: ${ body.length }\r\n\r\n`, 'ascii')

			try {
				process.sub.stdin.write(Buffer.concat([ header, body ]))
			} catch (e) {
				this.$.$mol_fail_log(e)
			}
		}

		request_async(method: string, params = {}) {
			const process = this.process()
			if (process.dead) return null

			const id = this.next_id++
			const promise = new $mol_promise<unknown>()
			this.send(id, method, params)
			this.pending.set(id, promise)
			return promise
		}

		protected request(method: string, params = {}) {
			return $mol_wire_sync(this).request_async(method, params)
		}

		@ $mol_mem
		protected process_inited() {
			const process = this.process()

			this.request('initialize', {
				processId: process.sub.pid,
				rootUri: this.root_uri(),
				capabilities: {},
			})
			this.send(undefined, 'initialized')
			return process
		}

		protected request_inited(method: string, params = {}) {
			this.process_inited()
			return this.request(method, params)
		}

		@ $mol_mem
		session() {
			return this.request_inited('custom/initializeAPISession') as {
				pipe?: string
			}
		}

		@ $mol_mem
		pipe() { return this.session().pipe ?? '' }
	}

}
