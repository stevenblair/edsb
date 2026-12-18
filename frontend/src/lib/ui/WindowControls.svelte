<script lang="ts">
  // Minimise / maximise / close for the desktop app, whose top bar doubles as the title bar.
  // Drawn as Windows 11 draws its own caption buttons (dark theme): 46 px wide, the title bar's
  // full height, the system's caption glyphs, a flat background on hover and press, and red for
  // close. The glyphs dim while the window is not the active one, as native ones do.
  import { Quit, WindowIsMaximised, WindowMinimise, WindowToggleMaximise } from '../../../wailsjs/runtime/runtime'
  import { guardResizeEdges, setMaximised } from '../backend/frameless.svelte'

  /** Segoe Fluent Icons / Segoe MDL2 Assets code points of the system caption glyphs. */
  const GLYPH = {
    minimise: '', // ChromeMinimize
    maximise: '', // ChromeMaximize
    restore: '', // ChromeRestore
    close: '', // ChromeClose
  }

  let maxed = $state(false)
  let active = $state(typeof document === 'undefined' ? true : document.hasFocus())

  async function sync() {
    try {
      maxed = await WindowIsMaximised()
      // No resize edges while maximised: a click at the screen edge reaches the button there.
      setMaximised(maxed)
    } catch {
      // Runtime not ready yet; the icon simply stays in its default state.
    }
  }

  $effect(() => {
    guardResizeEdges()
    void sync()
    const onResize = () => void sync()
    const onFocus = () => (active = true)
    const onBlur = () => (active = document.hasFocus())
    window.addEventListener('resize', onResize)
    window.addEventListener('focus', onFocus)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('resize', onResize)
      window.removeEventListener('focus', onFocus)
      window.removeEventListener('blur', onBlur)
    }
  })

  function toggle() {
    WindowToggleMaximise()
    setTimeout(() => void sync(), 150)
  }
</script>

<div class="wc" class:inactive={!active} role="group" aria-label="Window">
  <button type="button" aria-label="Minimise" title="Minimise" onclick={() => WindowMinimise()}>
    <span class="glyph" aria-hidden="true">{GLYPH.minimise}</span>
  </button>
  <button type="button" aria-label={maxed ? 'Restore down' : 'Maximise'} title={maxed ? 'Restore down' : 'Maximise'} onclick={toggle}>
    <span class="glyph" aria-hidden="true">{maxed ? GLYPH.restore : GLYPH.maximise}</span>
  </button>
  <button type="button" class="close" aria-label="Close" title="Close" onclick={() => Quit()}>
    <span class="glyph" aria-hidden="true">{GLYPH.close}</span>
  </button>
</div>

<style>
  /* Windows 11 dark-theme caption button colours (WinUI's title bar resources). */
  .wc {
    --cap-fg: #ffffff;
    --cap-fg-inactive: rgba(255, 255, 255, 0.3628);
    --cap-fg-pressed: rgba(255, 255, 255, 0.786);
    --cap-hover: rgba(255, 255, 255, 0.0605);
    --cap-pressed: rgba(255, 255, 255, 0.0419);
    --cap-close: #c42b1c;
    --cap-close-pressed: rgba(196, 43, 28, 0.9);
    --cap-close-fg-pressed: rgba(255, 255, 255, 0.7);
    display: flex;
    align-self: stretch;
    flex: none;
    margin: 0;
    padding: 0;
  }
  button {
    --wails-draggable: no-drag;
    width: 46px;
    height: 100%;
    margin: 0;
    padding: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    border: 0;
    border-radius: 0;
    background: transparent;
    color: var(--cap-fg);
    cursor: default;
    transition: background-color 83ms linear, color 83ms linear;
  }
  .inactive button {
    color: var(--cap-fg-inactive);
  }
  button:hover {
    background: var(--cap-hover);
    color: var(--cap-fg);
  }
  button:active {
    background: var(--cap-pressed);
    color: var(--cap-fg-pressed);
  }
  button.close:hover {
    background: var(--cap-close);
    color: #fff;
  }
  button.close:active {
    background: var(--cap-close-pressed);
    color: var(--cap-close-fg-pressed);
  }
  button:focus-visible {
    outline-offset: -3px;
  }
  .glyph {
    font-family: 'Segoe Fluent Icons', 'Segoe MDL2 Assets';
    font-size: 10px;
    font-weight: normal;
    font-style: normal;
    line-height: 1;
    /* Windows draws caption glyphs with grayscale antialiasing; WebView would use ClearType and
       leave coloured fringes. A layer of its own (transparent) makes Chromium draw it grayscale. */
    will-change: transform;
  }
</style>
