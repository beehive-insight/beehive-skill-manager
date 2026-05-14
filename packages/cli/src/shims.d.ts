declare module "tar" {
  const tar: any;
  export default tar;
}

declare module "pacote" {
  export function manifest(spec: string, opts?: any): Promise<any>;
  export function tarball(spec: string, opts?: any): Promise<Buffer>;
}

