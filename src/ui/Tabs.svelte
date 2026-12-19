<!-- A row of tabs (ARIA tabs pattern): one tab stop, the selected tab; the
     arrows, Home and End move between them; Enter or Space (a click) selects,
     not focus alone, as selecting changes the address. Each tab's id is
     `${prefix}-${tab.id}`, for its panel's aria-labelledby. -->
<script lang="ts">
  import Key from "./Key.svelte";

  let {tabs, selected, onselect, prefix, class: className, ...rest}: {
    tabs: {id: string; text: string}[];
    selected: string;
    onselect: (id: string) => void;
    prefix: string;
    class?: string;
    "aria-label": string;
  } = $props();

  let list: HTMLDivElement;

  function keydown(event: KeyboardEvent) {
    const keys = [...list.querySelectorAll<HTMLElement>("[role=tab]")];
    const at = keys.indexOf(document.activeElement as HTMLElement);
    const to = {ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: keys.length - 1}[event.key];
    if (to === undefined || at < 0) return;
    event.preventDefault();
    keys[(to + keys.length) % keys.length].focus();
  }
</script>

<div role="tablist" class={className} {...rest} bind:this={list} onkeydown={keydown}>
  {#each tabs as tab (tab.id)}
    <Key role="tab" id="{prefix}-{tab.id}" text={tab.text}
         aria-selected={tab.id === selected} tabindex={tab.id === selected ? 0 : -1}
         onclick={() => onselect(tab.id)} />
  {/each}
</div>
