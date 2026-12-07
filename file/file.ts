namespace $ {

	export type $mol_file_type = 'file' | 'dir' | 'link'

	export interface $mol_file_stat {
		type: $mol_file_type
		size: number
		mtime: Date
		// mtimeMs имеет большее разрешение, чем mtime
		mtimeMs: number | bigint
		ctime: Date
		birthtimeMs: number | bigint
	}

	export class $mol_file extends $mol_file_base {}

}
