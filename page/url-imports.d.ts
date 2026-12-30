// `<file>?url` gives the address of a file of the package (the kit follows the Vite convention).
declare module "*?url" {
  const url: string;
  export default url;
}

// Core's code editor package is checked here as source; its workers are the kit's.
declare module "*?worker" {
  const worker: new () => Worker;
  export default worker;
}
