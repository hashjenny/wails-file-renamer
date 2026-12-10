export namespace main {
	
	export class ItemMetadata {
	    path: string;
	    name: string;
	    created_date: string;
	    is_dir: boolean;
	
	    static createFrom(source: any = {}) {
	        return new ItemMetadata(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.name = source["name"];
	        this.created_date = source["created_date"];
	        this.is_dir = source["is_dir"];
	    }
	}
	export class RenameInstruction {
	    original_path: string;
	    target_name: string;
	
	    static createFrom(source: any = {}) {
	        return new RenameInstruction(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.original_path = source["original_path"];
	        this.target_name = source["target_name"];
	    }
	}
	export class RenameResult {
	    original_path: string;
	    original_name: string;
	    new_path: string;
	    new_name: string;
	    status: string;
	    error_message?: string;
	    is_dir: boolean;
	
	    static createFrom(source: any = {}) {
	        return new RenameResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.original_path = source["original_path"];
	        this.original_name = source["original_name"];
	        this.new_path = source["new_path"];
	        this.new_name = source["new_name"];
	        this.status = source["status"];
	        this.error_message = source["error_message"];
	        this.is_dir = source["is_dir"];
	    }
	}

}

