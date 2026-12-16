import brandMark from '../../../build/app-icon.svg?raw'

// The shell shares this trusted markup between About, update dialogs and notices.
// Keep the enterprise substitution in the build rather than changing upstream UI.
export default `${brandMark}
<style>
  .app-icon { padding:0; background:transparent; }
</style>`
