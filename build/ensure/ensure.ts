namespace $ {
	export interface $mol_build_ensure_plugin {
		ensure(path: string): boolean
		version(path: string): $mol_semver | null
	}

	export class $mol_build_ensure extends $mol_object {
		root() { return $mol_file.absolute('') }

		interactive() { return process.stdout.isTTY }
		pull_timeout_default() { return 120000 }
		pull_timeout() {
			let timeout = Number(this.$.$mol_env().MOL_BUILD_PULL_TIMEOUT)
			if ( Number.isNaN(timeout) ) return this.pull_timeout_default()

			return timeout
		}

		@ $mol_mem_key
		meta( path : string ) {

			let decls = [] as $mol_tree2[]

			const pack = this.$.$mol_file.absolute( path )

			for( const file of pack.sub() ) {
				if( !/\.meta\.tree$/.test( file.name() ) ) continue
				decls = decls.concat( this.$.$mol_tree2_from_string( file.text() , file.path() ).kids )
			}

			return decls.length ? this.$.$mol_tree2.list(decls, decls[0]?.span) : null
		}

		@ $mol_mem
		ensurer_git(): $mol_build_ensure_plugin {
			return this.$.$mol_build_ensure_git.make({
				root: () => this.root(),
				meta: path => this.meta(path),
				pull_timeout: () => this.pull_timeout(),
				interactive: () => this.interactive(),
			})
		}

		@ $mol_mem
		ensurer_fallback(): $mol_build_ensure_plugin {
			return this.$.$mol_build_ensure_npm.make({
				root: () => this.root(),
			})
		}

		@ $mol_mem
		ensurers() {
			return [
				this.ensurer_git()
			] as readonly ($mol_build_ensure_plugin | null)[]
		}

		@ $mol_mem_key
		version( path : string ): $mol_semver | null {
			this.ensure(path)
			const mod = this.$.$mol_file.absolute( path )
			const target = mod.type() === 'dir' ? path : mod.parent().path()

			for (const ensurer of [ ...this.ensurers(), this.ensurer_fallback() ]) {
				try {
					const version = ensurer?.version(target)
					if (version) return version
				} catch (e) {
					if ($mol_promise_like(e)) $mol_fail_hidden(e)
					$mol_fail_log(e)
				}
			}

			return null
		}

		@ $mol_mem_key
		ensure( path : string ): boolean {
			const mod = this.$.$mol_file.absolute( path )
			const parent = mod.parent()

			if( mod !== this.root() ) this.ensure( parent.path() )

			if (mod.exists() && mod.type() !== 'dir') return false

			for (const ensurer of this.ensurers()) {
				if (ensurer?.ensure(path)) return true
			}
			if (mod.exists()) return false

			if( parent === this.root() ) {
				throw new Error( `Root package "${ mod.relate( this.root() ) }" not found` )
			}

			return this.ensurer_fallback().ensure(path)
		}
	}
}
