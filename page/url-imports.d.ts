// `<file>?url` gives the address of a file of the package (the kit follows the Vite convention).
declare module "*?url" {
  const url: string;
  export default url;
}
