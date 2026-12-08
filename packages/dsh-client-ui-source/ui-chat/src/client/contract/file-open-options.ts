/** File navigation shared by the renderer and host opener without loading slot declarations. */
export interface OpenFileOptions {
  readonly revealInFileManager?: boolean
  /** 1-based line to reveal; absent means the beginning of the file. */
  readonly line?: number
}
