namespace $ {

	export class $mol_file_test_mock extends $mol_file_node {
		static flush_waiters = [] as ($mol_promise<void>)[]

		static override flush() {
			const res = super.flush()
			this.flush_waiters.forEach(promise => promise.done())
			this.flush_waiters = []
			return res
		}

		static waiter_make() {
			const waiter = new $mol_promise()
			this.flush_waiters.push(waiter)
			return waiter
		}

		// subpath relative to tmp dir or absolute (included tmp dir):
		// a/b = mkdir -p a/b
		// a/b/c.txt = mkdir -p a/b && touch a/b/c.txt
		static touch(subpath: string, data = '1') {
			let full = $node.path.isAbsolute(subpath) ? subpath : $node.path.join(this.base, subpath)
			const has_file = full.endsWith('.txt')
			const dir = has_file ? $node.path.dirname(full) : full
			const filename = has_file ? $node.path.basename(full) : ''

			dir && $node.fs.mkdirSync(dir, { recursive: true })
			filename && $node.fs.writeFileSync(full, data)
		}

		// rm/-rf: удалить файл или папку
		static rm(subpath: string) {
			let full = $node.path.isAbsolute(subpath) ? subpath : $node.path.join(this.base, subpath)
			$node.fs.rmSync(full, { recursive: true })
		}

		static async tmp(task: (factory: typeof $mol_file_test_mock) => Promise<unknown>) {
			const base = $node.fs.mkdtempSync( $node.path.join( $node.os.tmpdir(), 'mol_file_test_' ) )

			try {
				class File_tmpdir_based extends $mol_file_test_mock { static base = base }
				await task( File_tmpdir_based )
			} finally {
				$node.fs.rmSync( base, { recursive: true, force: true } )
			}
		}
	}

}

