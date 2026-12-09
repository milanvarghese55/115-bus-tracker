import "dotenv/config";
import { createApp } from "./app.ts";
import { loadConfig } from "./config.ts";
import { openStore, startBackground } from "./store.ts";

const config = loadConfig();
const store = openStore(config);
startBackground(store, config);

const app = createApp(store);
app.listen(config.port, () => {
  const mode = store.mode === "demo" ? "demo data" : "live NTA feed";
  console.log(`Route 115 API listening on http://127.0.0.1:${config.port} (${mode})`);
});
