<script lang="ts">
  // Inline stroke icon from SHELL_ICON. Decorative: label the button that holds it instead.
  import { SHELL_ICON } from './shell-util/icons'

  interface Props {
    name: keyof typeof SHELL_ICON
    size?: number
  }
  let { name, size = 16 }: Props = $props()
</script>

<svg class="ico" viewBox="0 0 24 24" width={size} height={size} aria-hidden="true"><path d={SHELL_ICON[name]} /></svg>

<style>
  .ico {
    flex: none;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
</style>
