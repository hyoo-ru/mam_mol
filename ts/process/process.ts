namespace $ {

	export type $mol_ts_process_message_error = {
		code?: number
		message?: string
	}

	export type $mol_ts_process_message = {
		jsonrpc?: string
		id?: number | string
		method?: string
		params?: unknown
		result?: unknown
		error?: $mol_ts_process_message_error
	}

	/**
	 * Долгоживущий LSP-процесс TypeScript 7.
	 *
	 * Запускает `tsc --lsp --stdio`, ведёт stdio-транспорт и JSON-RPC запросы.
	 */
	export class $mol_ts_process extends $mol_object {

		root() { return '.' }

		protected buffer: Buffer = Buffer.alloc(0)
		protected next_id = 1

		protected pending = new Map< string | number, $mol_promise<unknown>>()

		tsc_path() { return this.$.$mol_file.absolute(this.root()).resolve('node_modules/typescript7/bin/tsc').path() }
		node_path() { return process.execPath }

		// `typescript7/bin/tsc` — JS-лаунчер, который делает execve в нативный Go-бинарник tsgo.
		// Поэтому Node-флаг --max-old-space-size не действует: мягкий лимит памяти
		// задаётся через GOMEMLIMIT (цель для GC Go-рантайма).
		// Жёсткий лимит — только через cgroup/контейнер (например, systemd-run --scope -p MemoryMax=...).
		max_mem_gb() { return 4 }

		env() {
			return {
				// Go не принимает дробные GiB в GOMEMLIMIT, поэтому переводим в целые байты.
				GOMEMLIMIT: `${ Math.round( this.max_mem_gb() * 1024 ** 3 ) }`,
				... this.$.$mol_env(),
			}
		}

		@ $mol_mem
		protected restarts(reset?: null): number {
			return 1 + ($mol_wire_probe(() => this.restarts()) ?? -1)
		}

		protected restart_timer: null | ReturnType<typeof setTimeout> = null

		override destructor() {
			this.restart_timer && clearTimeout(this.restart_timer)
		}


		@ $mol_mem
		process(reset?: null) {
			this.restarts()
			const cwd = this.root()
			const tsc_path = this.tsc_path()
			const node_path = this.node_path()
			const env = this.env()

			const args = [ tsc_path, '--lsp', '--stdio' ]

			const log_object = {
				place: `${this}.process()`,
				message: 'Run',
				node_path,
				tsc_path,
				args,
			}
			
			this.$.$mol_log3_rise(log_object)

			const sub = this.$.$mol_run_spawn(
				node_path,
				args,
				{
					cwd,
					env,
					stdio: [ 'pipe', 'pipe', 'inherit' ],
				},
			)

			if (!sub.stdin || !sub.stdout) {
				sub.kill('SIGKILL')
				throw new Error('LSP stdio unavailable', { cause: { node_path, tsc_path } })
			}

			const destructor = () => {
				this.fail()
				sub.stdin?.end()
				sub.kill('SIGKILL')
			}

			const instance = { sub, dead: false, destructor }

			sub.stdout.on('data', chunk => instance.dead ? null : this.handle_buffer(chunk))
			sub.on('exit', ( code, signal ) => instance.dead ? null : this.fail(new Error('LSP error exit', { cause: { node_path, tsc_path, code, signal }})))
			sub.on('error', error => instance.dead ? null : this.fail(error))

			return instance
		}

		protected fail(error?: Error) {
			error && this.$.$mol_fail_log(error)

			const prev = $mol_wire_probe(() => this.process())
			if ( ! prev || prev.dead ) return

			prev.dead = true

			this.buffer = Buffer.alloc(0)

			const tsc_path = this.tsc_path()
			const node_path = this.node_path()
			const promise_error = error ?? new Error('LSP normal exit', { cause: { node_path, tsc_path } })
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

				let message: undefined | $mol_ts_process_message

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

		// Точка расширения для ответов на запросы сервера.
		message_result(message: $mol_ts_process_message): unknown {
			return null
		}

		protected handle(message: $mol_ts_process_message) {
			if (message.id === undefined) return
			if (typeof message.method === 'string') {
				try {
					this.response(message.id, this.message_result(message))
				} catch (error) {
					this.$.$mol_fail_log(error)
					const error_message = error instanceof Error ? error.message : String(error)
					// -32603 — стандартный код ошибки JSON-RPC 2.0 «Internal error»
					this.response_error(message.id, { code: -32603, message: error_message })
				}
				return
			}

			const waiter = this.pending.get(message.id)
			if (!waiter) return

			this.pending.delete(message.id)

			if (message.error) {
				waiter.fail(new Error(message.error.message ?? 'LSP message error', { cause: message }))
			} else {
				waiter.done(message.result)
			}
		}

		protected send(message: Omit< $mol_ts_process_message, 'jsonrpc' >) {
			const process = this.process()
			if (process.dead || ! process.sub.stdin) return

			const data: $mol_ts_process_message = {
				jsonrpc: '2.0',
				... message,
			}

			const body = Buffer.from(JSON.stringify(data), 'utf8')
			const header = Buffer.from(`Content-Length: ${ body.length }\r\n\r\n`, 'ascii')

			try {
				process.sub.stdin.write(Buffer.concat([ header, body ]))
			} catch (e) {
				this.$.$mol_fail_log(e)
			}
		}

		protected response(id: number | string, params: unknown) {
			return this.send({ id, result: params })
		}

		protected response_error(id: number | string, error: $mol_ts_process_message_error) {
			return this.send({ id, error })
		}

		notify(method: string | undefined, params: unknown = {}) {
			return this.send({ method, params })
		}

		request_async(method: string, params = {}) {
			const process = this.process()
			if (process.dead) throw new Error('LSP is dead', { cause: process })

			const id = this.next_id++
			const promise = new $mol_promise<unknown>()
			this.send({ id, method, params })
			this.pending.set(id, promise)
			return promise
		}

		request(method: string, params = {}) {
			return $mol_wire_sync(this).request_async(method, params)
		}


	}
}
