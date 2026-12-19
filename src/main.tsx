// The Ouverture radio page (App.tsx), rendered where index.html leaves it.

// the tokens and the global styles first: the components' own (beside them) after
import "./styles/tokens.css";
import "./styles/global.css";
import {render} from "preact";
import {App} from "./App";

render(<App />, document.body);
