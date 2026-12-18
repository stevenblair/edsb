<script lang="ts">
  // The open file's name in the top bar, as a menu of what concerns the file as a whole: where it
  // comes from and the other files there ("Bindings files"), opening something else (website),
  // showing the folder, reloading it, starting from a layout, and the backups.
  import { app } from '../app/store.svelte'
  import { desktopAvailable } from '../backend/desktop'
  import MenuButton from './kit/MenuButton.svelte'
  import { mobile } from '../app/mobile.svelte'
  import type { MenuItem } from './kit/menu'
  import { startFromLayout } from './shell-util/interact'

  const desktop = desktopAvailable()
  const s = $derived(app.backendState)
  const dir = $derived(app.listing?.dir || s?.bindingsDir || '')
  /** Reading the file again needs the folder it came from (not a file picked on the website). */
  const canReload = $derived(!!s && s.kind !== 'file' && !app.isSample)

  /** Where the file comes from, in the player's words (the button's tooltip). */
  const source = $derived.by(() => {
    if (!s) return app.fileName
    if (app.isSample) return 'Example bindings bundled with the app. Nothing on your computer is changed.'
    if (s.kind === 'file') return `${app.fileName}, opened from your computer`
    return `${app.fileName} in ${s.bindingsDir}`
  })

  const items = $derived<MenuItem[]>([
    ...(desktop
      ? []
      : [
          {
            id: 'open',
            label: app.isSample ? 'Open your bindings…' : 'Open other bindings…',
            title: 'Connect the game’s Bindings folder, or pick a .binds file',
          },
        ]),
    { id: 'files', label: 'Bindings files…', title: 'Where your bindings come from, and the other .binds files there' },
    ...(s?.can.openFolder && dir ? [{ id: 'folder', label: 'Show the folder', title: dir }] : []),
    ...(canReload
      ? [
          {
            id: 'reload',
            label: 'Reload from disk',
            disabled: app.dirty,
            title: app.dirty ? 'Apply or discard your changes first' : 'Read the file again (the game may have changed it)',
          },
        ]
      : []),
    {
      id: 'layout',
      label: 'Start from a layout…',
      separator: true,
      title: 'Whole arrangements of the devices in view, previewed before anything changes',
    },
    { id: 'backups', label: 'Backups…', note: mobile.on ? undefined : 'Ctrl+B', separator: true, title: 'Backups taken before each change' },
  ])

  function onselect(id: string) {
    if (id === 'open') app.dialog = 'open'
    else if (id === 'files') app.dialog = 'files'
    else if (id === 'folder') void app.openFolder(dir)
    else if (id === 'reload') void app.reload()
    else if (id === 'layout') startFromLayout()
    else if (id === 'backups') app.dialog = 'backups'
  }
</script>

<MenuButton variant="bar" ariaLabel="File: {app.fileName || 'No file'}" title={source} {items} {onselect}>
  {#snippet label()}<span class="file">{app.fileName || 'No file'}</span>{/snippet}
</MenuButton>

<style>
  .file {
    font-family: var(--font-mono);
    font-size: var(--fs-sm);
    font-weight: 400;
    color: var(--fg);
  }
</style>
