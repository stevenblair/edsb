export namespace api {
	
	export class Capabilities {
	    applyInPlace: boolean;
	    backups: boolean;
	    restore: boolean;
	    buttonMaps: boolean;
	    detectGame: boolean;
	    chooseDirs: boolean;
	    openFolder: boolean;
	
	    static createFrom(source: any = {}) {
	        return new Capabilities(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.applyInPlace = source["applyInPlace"];
	        this.backups = source["backups"];
	        this.restore = source["restore"];
	        this.buttonMaps = source["buttonMaps"];
	        this.detectGame = source["detectGame"];
	        this.chooseDirs = source["chooseDirs"];
	        this.openFolder = source["openFolder"];
	    }
	}
	export class BackendState {
	    kind: string;
	    platform: string;
	    bindingsDir: string;
	    backupDir: string;
	    gameRunning: boolean;
	    can: Capabilities;
	    bindingsDirFixedBy?: string;
	    backupDirFixedBy?: string;
	
	    static createFrom(source: any = {}) {
	        return new BackendState(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.kind = source["kind"];
	        this.platform = source["platform"];
	        this.bindingsDir = source["bindingsDir"];
	        this.backupDir = source["backupDir"];
	        this.gameRunning = source["gameRunning"];
	        this.can = this.convertValues(source["can"], Capabilities);
	        this.bindingsDirFixedBy = source["bindingsDirFixedBy"];
	        this.backupDirFixedBy = source["backupDirFixedBy"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class BackupInfo {
	    id: string;
	    created: string;
	    label: string;
	    reason: string;
	    fileCount: number;
	    bytes: number;
	    path: string;
	
	    static createFrom(source: any = {}) {
	        return new BackupInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.created = source["created"];
	        this.label = source["label"];
	        this.reason = source["reason"];
	        this.fileCount = source["fileCount"];
	        this.bytes = source["bytes"];
	        this.path = source["path"];
	    }
	}
	export class BindsFileInfo {
	    name: string;
	    preset: string;
	    major: number;
	    minor: number;
	    modified: string;
	    size: number;
	
	    static createFrom(source: any = {}) {
	        return new BindsFileInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.preset = source["preset"];
	        this.major = source["major"];
	        this.minor = source["minor"];
	        this.modified = source["modified"];
	        this.size = source["size"];
	    }
	}
	export class BindsListing {
	    dir: string;
	    files: BindsFileInfo[];
	    startPreset: string[];
	    active: string;
	
	    static createFrom(source: any = {}) {
	        return new BindsListing(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.dir = source["dir"];
	        this.files = this.convertValues(source["files"], BindsFileInfo);
	        this.startPreset = source["startPreset"];
	        this.active = source["active"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}

}

export namespace hidinput {
	
	export class DeviceInfo {
	    device: string;
	    name: string;
	    connected: boolean;
	    buttons: number;
	    axes: string[];
	    hasPov: boolean;
	
	    static createFrom(source: any = {}) {
	        return new DeviceInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.device = source["device"];
	        this.name = source["name"];
	        this.connected = source["connected"];
	        this.buttons = source["buttons"];
	        this.axes = source["axes"];
	        this.hasPov = source["hasPov"];
	    }
	}
	export class Status {
	    kind: string;
	    supported: boolean;
	    running: boolean;
	    devices: DeviceInfo[];
	    note: string;
	
	    static createFrom(source: any = {}) {
	        return new Status(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.kind = source["kind"];
	        this.supported = source["supported"];
	        this.running = source["running"];
	        this.devices = this.convertValues(source["devices"], DeviceInfo);
	        this.note = source["note"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}

}

