namespace $ {
	export class $mol_semver extends $mol_object {
		constructor(
			public major = 0,
			public minor = 0,
			public patch = 0,
			public pre = '',
			public build = '',
		) { super() }

		static from_string(str: string) {
			const [_ , major, minor, patch, pre, build] = str.match(/^(\d+)\.(\d+)\.(\d+)(?:-([^+]+))?(?:\+(.+))?$/) ?? []
			return new $mol_semver(Number(major ?? 0), Number(minor ?? 0), Number(patch ?? 0), pre || '', build || '')
		}

		override toString() {
			return `${this.major}.${this.minor}.${this.patch}${this.pre ? `-${this.pre}` : ''}${this.build ? `+${this.build}` : ''}`
		}

		toJSON() { return this.toString() }

		less(published: $mol_semver) {
			if( published.major > this.major ) return true
			if( published.major === this.major && published.minor > this.minor ) return true
			if( published.major === this.major && published.minor === this.minor && published.patch > this.patch ) return true

			return false
		}
	}
}
