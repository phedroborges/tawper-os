/**
 * Gera as variáveis de ambiente do Supabase auto-hospedado (EasyPanel),
 * com segredos novos e aleatórios.
 *
 * Uso:  node supabase/gerar-env-selfhost.mjs https://api.seu-dominio [arquivo-de-saida]
 *
 * O arquivo sai por padrão na pasta do usuário, fora do projeto, e os
 * segredos não são exibidos na tela. Não sobrescreve arquivo existente:
 * trocar segredos de um servidor já instalado quebra o acesso.
 */
import { createHmac, randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const [url, saida = join(homedir(), "tawper-supabase.env")] = process.argv.slice(2);
if (!url || !/^https:\/\/[^/\s]+\/?$/.test(url)) {
  console.error("Informe o endereço da API, ex.: node supabase/gerar-env-selfhost.mjs https://api.suaempresa.com.br");
  process.exit(1);
}
const publica = url.replace(/\/$/, "");

const hex = (bytes) => randomBytes(bytes).toString("hex");
const b64url = (v) => Buffer.from(JSON.stringify(v)).toString("base64url");

const jwtSecret = hex(32);
const agora = Math.floor(Date.now() / 1000);

function chave(role) {
  const corpo = `${b64url({ alg: "HS256", typ: "JWT" })}.${b64url({
    role,
    iss: "supabase",
    iat: agora,
    exp: agora + 5 * 365 * 24 * 3600,
  })}`;
  return `${corpo}.${createHmac("sha256", jwtSecret).update(corpo).digest("base64url")}`;
}

const env = {
  POSTGRES_PASSWORD: hex(24),
  JWT_SECRET: jwtSecret,
  ANON_KEY: chave("anon"),
  SERVICE_ROLE_KEY: chave("service_role"),
  DASHBOARD_USERNAME: "tawper",
  DASHBOARD_PASSWORD: `a${hex(16)}`,
  SECRET_KEY_BASE: hex(32),
  VAULT_ENC_KEY: hex(16),
  PG_META_CRYPTO_KEY: hex(24),
  LOGFLARE_PUBLIC_ACCESS_TOKEN: hex(24),
  LOGFLARE_PRIVATE_ACCESS_TOKEN: hex(24),
  S3_PROTOCOL_ACCESS_KEY_ID: hex(16),
  S3_PROTOCOL_ACCESS_KEY_SECRET: hex(32),

  SUPABASE_PUBLIC_URL: publica,
  API_EXTERNAL_URL: publica,
  SITE_URL: publica,
  ADDITIONAL_REDIRECT_URLS: "",
  JWT_EXPIRY: "3600",

  DISABLE_SIGNUP: "true",
  ENABLE_EMAIL_SIGNUP: "true",
  ENABLE_EMAIL_AUTOCONFIRM: "false",
  ENABLE_ANONYMOUS_USERS: "false",
  ENABLE_PHONE_SIGNUP: "false",
  ENABLE_PHONE_AUTOCONFIRM: "false",

  // Envio de e-mail não configurado: o app cria usuários já confirmados.
  SMTP_HOST: "supabase-mail",
  SMTP_PORT: "2500",
  SMTP_USER: "",
  SMTP_PASS: "",
  SMTP_ADMIN_EMAIL: "admin@example.com",
  SMTP_SENDER_NAME: "Tawper",
  MAILER_URLPATHS_INVITE: "/auth/v1/verify",
  MAILER_URLPATHS_CONFIRMATION: "/auth/v1/verify",
  MAILER_URLPATHS_RECOVERY: "/auth/v1/verify",
  MAILER_URLPATHS_EMAIL_CHANGE: "/auth/v1/verify",

  POSTGRES_HOST: "db",
  POSTGRES_DB: "postgres",
  POSTGRES_PORT: "5432",
  POOLER_TENANT_ID: "tawper",
  POOLER_DEFAULT_POOL_SIZE: "20",
  POOLER_MAX_CLIENT_CONN: "100",
  POOLER_DB_POOL_SIZE: "5",

  // O schema "app" não entra aqui: ainda não existe antes da restauração.
  PGRST_DB_SCHEMAS: "public,storage,graphql_public",
  PGRST_DB_MAX_ROWS: "1000",
  PGRST_DB_EXTRA_SEARCH_PATH: "public,extensions",

  STUDIO_DEFAULT_ORGANIZATION: "Tawper",
  STUDIO_DEFAULT_PROJECT: "TawperOS",
  OPENAI_API_KEY: "",
  FUNCTIONS_VERIFY_JWT: "false",
  IMGPROXY_AUTO_WEBP: "true",
  GLOBAL_S3_BUCKET: "stub",
  REGION: "stub",
  STORAGE_TENANT_ID: "stub",
  DOCKER_SOCKET_LOCATION: "/var/run/docker.sock",
};

const texto = Object.entries(env).map(([k, v]) => `${k}=${v}`).join("\n") + "\n";
try {
  writeFileSync(saida, texto, { flag: "wx", mode: 0o600 });
} catch (e) {
  if (e.code !== "EEXIST") throw e;
  console.error(`Já existe ${saida}. Nada foi alterado.`);
  process.exit(1);
}
console.log(`Variáveis gravadas em ${saida}`);
console.log("Guarde esse arquivo num cofre de senhas. Não envie por chat nem coloque no Git.");
