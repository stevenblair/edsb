<script lang="ts">
  // At the bottom of the side panel: what the colours of the bound actions mean (as in Help).
  import { TONES } from './shell-util/tones'
</script>

<ul class="legend" aria-label="Colours of the actions">
  {#each TONES as [tone, name, what] (tone)}
    <li class="tone-{tone}" title="{name}: {what}"><span class="dot" aria-hidden="true"></span>{name}</li>
  {/each}
</ul>

<style>
  .legend {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 14px;
    flex: none;
    margin: 0;
    padding: 8px 12px;
    border-top: 1px solid var(--line);
    list-style: none;
    font-size: var(--fs-xs);
    font-weight: 600;
  }
  li {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    cursor: default;
  }
  .dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: currentColor;
  }
</style>
