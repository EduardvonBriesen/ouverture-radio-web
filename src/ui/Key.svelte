<!-- A key: a button of the page's font, solid a moment when pressed, and
     what it does (its word, else its label, else its text) on the display
     while it is hovered or focused. Any button attribute passes through. -->
<script lang="ts">
  import type {HTMLButtonAttributes} from "svelte/elements";
  import {hint} from "./hint.svelte";
  import {pressable} from "./press";

  let {text, word, ...rest}: Omit<HTMLButtonAttributes, "children"> & {
    /** what the key shows */
    text: string;
    /** what it does, in a word, on the display (default: its label, else its text) */
    word?: string;
  } = $props();

  let pointed = $state(false), focused = $state(false);
  const told = $derived((word ?? rest["aria-label"] ?? text).toUpperCase());

  $effect(() => {
    if (!pointed && !focused) return;
    hint.word = told;
    return () => { if (hint.word === told) hint.word = ""; };
  });
</script>

<button type="button" data-word={word} {...rest} {@attach pressable}
        onpointerenter={e => { pointed = true; rest.onpointerenter?.(e); }}
        onpointerleave={e => { pointed = false; rest.onpointerleave?.(e); }}
        onfocus={e => { focused = true; rest.onfocus?.(e); }}
        onblur={e => { focused = false; rest.onblur?.(e); }}>{text}</button>
