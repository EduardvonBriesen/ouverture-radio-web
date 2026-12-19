// .svelte files for plain TypeScript (vp check): any component. svelte-check
// reads the files themselves (tsconfig.svelte.json), with their real props.
declare module "*.svelte" {
  import type {Component} from "svelte";
  const component: Component<any>;
  export default component;
}
