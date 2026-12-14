namespace $ {
	
	export class $mol_file_web extends $mol_file_webdav {
		
		static override base = new URL( '.' ,
			( $mol_dom_context.document?.currentScript as HTMLScriptElement )?.['src'] ?? globalThis.location.href
		).toString()

		// Вотчер выключен, версия всегда будет одна
		// Если пустая строка - будет считаться, что файла нет
		override version() { return '1' }
		// Ворнинги подавляем, иначе в каждом приложении, загружающим локали, будет ворнинг
		// override watcher() { return { destructor() {} }}

		protected override info() {
			// Директории не поддерживаются
			try {
				const response = this.fetch({ method: 'HEAD' })
				const headers = response.headers()

				let size = Number(headers.get('Content-Length'))
				if (Number.isNaN(size)) size = 0
	
				const last = headers.get('Last-Modified')
	
				const mtime = last ? new Date(last).getTime() : Date.now()
	
				return this.stat_make(size, mtime)

			} catch (error) {
				if (
					error instanceof Error
					&& error.cause instanceof $mol_fetch_response
					&& error.cause.native.status === 404
				) return null

				$mol_fail_hidden(error)
			}

		}
	
	}

	$.$mol_file = $mol_file_web
}
