// The build reads the Hunspell dictionary files as text.
declare module '*.aff' {
  const text: string
  export default text
}
declare module '*.dic' {
  const text: string
  export default text
}
