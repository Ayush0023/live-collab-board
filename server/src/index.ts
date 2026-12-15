import { createServer } from "node:http";
import { createApp } from "./app.js";
import { config } from "./config.js";
import { prisma } from "./db.js";
import { initRealtime } from "./realtime/io.js";

const app = createApp();
const server = createServer(app);
initRealtime(server);

server.listen(config.port, () => {
  console.log(`API + realtime on http://localhost:${config.port}`);
});

const shutdown = async () => {
  server.close();
  await prisma.$disconnect();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
