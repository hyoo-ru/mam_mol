namespace $ {

	export type $mol_file_type = 'file' | 'dir' | 'link'

	export interface $mol_file_stat {
		type: $mol_file_type
		size: number | bigint
		// mtime, время изменения папки/файла, его может задать юзер
		modified: number | bigint
		// время создания
		created: number | bigint
	}

	export class $mol_file extends $mol_file_base {}

}
