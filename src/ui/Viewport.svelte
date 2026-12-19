<!-- The page fitted to the screen (layout.ts): as high as what is visible,
     the text's dot on whole screen pixels, never scrolled (a phone's page runs
     on below the screen); onresize after, for what else is measured. -->
<script lang="ts">
  import {onMount} from "svelte";
  import {fitHeight, fitText, typing} from "./layout";

  let {onresize}: {onresize?: () => void} = $props();

  // the keyboard gone, the phone turned: the page as high as the screen
  // again (when the browser sends no resize after it)
  let later: ReturnType<typeof setTimeout> | undefined;
  const fitLater = () => {
    clearTimeout(later);
    later = setTimeout(fitHeight, 300);
  };

  onMount(() => {
    // the page at its top, always: not where it was left on a reload
    history.scrollRestoration = "manual";
    fitHeight();
    fitText();
    window.visualViewport?.addEventListener("resize", fitHeight);
    return () => {
      window.visualViewport?.removeEventListener("resize", fitHeight);
      clearTimeout(later);
    };
  });
</script>

<svelte:window
  onresize={() => { fitHeight(); fitText(); onresize?.(); }}
  onorientationchange={fitLater}
  onscroll={() => { if (!typing() && (window.scrollY || window.scrollX)) window.scrollTo(0, 0); }} />
<svelte:document onfocusout={fitLater} />
