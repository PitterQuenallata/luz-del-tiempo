# Despliegue en Debian (VPS de producción) — La Luz del Tiempo

Actualizado el 2026-12-10.

Todo corre en Docker: la radio, la API, la web, el panel, Postgres y Caddy. En el servidor no hay Node, ni pnpm, ni Dokploy, ni Traefik. Caddy pone el HTTPS.

Esta guía sirve para repetir la instalación en otro servidor, para cambiar al dominio real y para actualizar el código.

## 0. El servidor
- Contabo Cloud VPS 4: 4 vCPU, 8 GB RAM, 100 GB. Debian 13 (trixie).
- IP: `77.216.195.175`.
- Usuario `debian` con `sudo`. Login de root desactivado. Se entra solo con llave SSH.
- Es el servidor de producción, con usuarios reales. Antes de cambiar algo, haz una copia (sección 9).

## 1. Sistema base
Ya hecho en el servidor. Para repetirlo en uno nuevo, con el usuario `debian`:

**Hora**
```
sudo timedatectl set-timezone America/La_Paz
```

**SSH solo con llave.** Antes de cerrar tu sesión, abre otra y comprueba que entras con la llave.
```
sudo tee /etc/ssh/sshd_config.d/10-solo-llave.conf <<'EOF'
PasswordAuthentication no
PermitRootLogin no
EOF
sudo systemctl restart ssh
```

**Firewall (ufw)**
```
sudo apt-get install -y ufw
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow 22/tcp
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw allow 8000:8199/tcp
sudo ufw enable
```
Ojo: Docker no respeta ufw para los puertos publicados. Lo que queda abierto de verdad depende de los `ports:` de los compose (ver sección 4).

**Actualizaciones de seguridad automáticas**
```
sudo apt-get install -y unattended-upgrades
sudo dpkg-reconfigure -plow unattended-upgrades
```

**Swap de 2 GB** (con `swappiness` bajo, para que el sistema use RAM primero)
```
sudo fallocate -l 2G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
echo 'vm.swappiness=10' | sudo tee /etc/sysctl.d/99-swap.conf
sudo sysctl -p /etc/sysctl.d/99-swap.conf
```

**fail2ban** (protege SSH)
```
sudo apt-get install -y fail2ban
sudo tee /etc/fail2ban/jail.local <<'EOF'
[sshd]
enabled = true
EOF
sudo systemctl enable --now fail2ban
sudo fail2ban-client status sshd
```

**Docker** (repositorio oficial de Docker)
```
sudo apt-get update && sudo apt-get install -y ca-certificates curl
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/debian/gpg -o /etc/apt/keyrings/docker.asc
echo "deb [signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/debian $(. /etc/os-release && echo $VERSION_CODENAME) stable" | sudo tee /etc/apt/sources.list.d/docker.list
sudo apt-get update && sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-compose-plugin
```

Configuración de Docker. `userland-proxy: false` evita un proceso `docker-proxy` por cada puerto publicado (son 40 puertos de radio). Los logs se limitan para que no llenen el disco:
```
sudo tee /etc/docker/daemon.json <<'EOF'
{
  "userland-proxy": false,
  "log-driver": "json-file",
  "log-opts": { "max-size": "10m", "max-file": "3" }
}
EOF
sudo systemctl restart docker
sudo usermod -aG docker debian
```
Cierra la sesión SSH y vuelve a entrar para que cuente el grupo `docker`. Comprueba con `docker compose version`.

## 2. Código, secretos y datos
Carpetas:
```
sudo mkdir -p /opt/luz-del-tiempo /opt/luz-radio/data /opt/luz-secretos
sudo chown -R debian:debian /opt/luz-del-tiempo /opt/luz-radio /opt/luz-secretos
```

Código: el servidor clona el repo de GitHub con una *deploy key* (llave de solo lectura, solo para este repo):
```
ssh-keygen -t ed25519 -N "" -C "vps-luz-deploy" -f ~/.ssh/github_deploy
printf 'Host github.com\n  IdentityFile ~/.ssh/github_deploy\n  IdentitiesOnly yes\n' >> ~/.ssh/config
cat ~/.ssh/github_deploy.pub    # pegarla en GitHub → Settings → Deploy keys (sin permiso de escritura)
git clone git@github.com:PitterQuenallata/luz-del-tiempo.git /opt/luz-del-tiempo
```
El código se cambia SOLO en el repo (en la Mac); el servidor nunca se edita a mano.

En el servidor, crea los archivos de configuración:
```
cd /opt/luz-del-tiempo
cp infra/prod/prod.env.example infra/prod/.env
cp infra/radio/.env.example infra/radio/.env
```

Genera los secretos con:
```
openssl rand -base64 32   # BETTER_AUTH_SECRET y RADIO_SECRET_KEY (32 bytes en base64)
openssl rand -hex 32      # contraseñas y tokens
```

Dónde va cada uno:
- `infra/prod/.env`: `BETTER_AUTH_SECRET`, `POSTGRES_PASSWORD`, `RADIO_API_TOKEN`, `RADIO_SECRET_KEY`.
- `infra/radio/.env`: `ICECAST_SOURCE_PASSWORD`, `ICECAST_ADMIN_PASSWORD`, `RADIO_API_TOKEN`, `RADIO_CONTROL_KEY`.
- `RADIO_API_TOKEN` tiene que ser igual en los dos archivos.
- En `infra/radio/.env`, `ICECAST_HOSTNAME` y `PUBLIC_STREAM_HOST` llevan la IP del VPS.

Los dominios de `infra/prod/.env` quedan con sslip.io mientras no haya dominio (ver sección 5).

Firebase (avisos con la app cerrada): la clave de la cuenta de servicio no va en el repo. Cópiala desde tu Mac y protégela:
```
scp <ruta-local>/firebase-admin.json debian@77.216.195.175:/opt/luz-secretos/firebase-admin.json
chmod 600 /opt/luz-secretos/firebase-admin.json
```
(`FIREBASE_ADMIN_HOST` en `infra/prod/.env` apunta a esa ruta.)

Servidor nuevo: antes de encender emisoras, copia de la copia de seguridad (sección 9) la carpeta `config` a `/opt/luz-radio/data/config`, y los audios a `/opt/luz-radio/data/music`.

## 3. Arranque
Desde `/opt/luz-del-tiempo`, en este orden:

1. La radio primero. Crea la red `luz-interna` que usa la app:
   ```
   docker compose -f infra/radio/compose.yaml --env-file infra/radio/.env up -d --build
   ```
2. La app (Postgres, API, web, panel y Caddy):
   ```
   docker compose -f infra/prod/compose.yaml --env-file infra/prod/.env up -d --build
   ```

La API aplica sola las migraciones de la base al arrancar. Caddy pide los certificados HTTPS en la primera visita a cada dominio.

## 4. Puertos (lo que de verdad está abierto)
Docker publica sus puertos por encima de ufw. Por eso se revisa el `ports:` de cada compose:

| Puerto | Qué es | ¿Desde internet? |
|---|---|---|
| 80, 443 | Caddy (web, panel, API, HLS) | Sí |
| `base` de cada emisora (8000, 8010…) | Icecast: oyentes | Sí |
| `base+5` de cada emisora (8005, 8015…) | Harbor: locutores en vivo | Sí |
| `base+4` de cada emisora (8004, 8014…) | Control de Liquidsoap | **No** (no se publica) |
| 4100 | radio-api | No (solo `127.0.0.1`) |
| 5432, 4000, web, panel | Postgres, API, web, panel | No (solo red interna de Docker) |

Comprobación: desde otra máquina, `nc -zv 77.216.195.175 8004` tiene que fallar.

## 5. Dominios
Mientras no haya dominio, se usa sslip.io (`77-216-195-175.sslip.io`, con los prefijos `api.`, `panel.` y `radio.`).

Para pasar a un dominio real:
1. Apunta los registros A del dominio (y de sus subdominios) a `77.216.195.175`.
2. En `infra/prod/.env` cambia `DOMINIO`, `API_DOMINIO`, `PANEL_DOMINIO`, `RADIO_DOMINIO`, `BETTER_AUTH_URL`, `CORS_ORIGINS`, `PUBLIC_WEB_URL`, `PUBLIC_API_URL` y `PUBLIC_HLS_BASE`.
3. Recrea lo que cambió. Web y panel guardan la URL de la API al compilarse, así que hay que reconstruirlos:
   ```
   docker compose -f infra/prod/compose.yaml --env-file infra/prod/.env up -d --build web panel api caddy
   ```
4. La app móvil de Play Store tiene la URL de la API fija al compilar (`apps/mobile/eas.json`). El emisor `.exe` trae la URL por defecto en `apps/emisor/src-tauri/src/cuenta.rs`. Los dos necesitan una compilación nueva cuando ya se sepa el dominio final.

## 6. Emisoras
- Cada emisora recibe un bloque de 10 puertos desde la API: `base` (oyentes), `base+4` (control) y `base+5` (locutores).
- La lista publicada en `infra/radio/compose.yaml` cubre 20 emisoras (8000–8190). Crear o borrar emisoras en el panel no necesita tocar Docker.
- Cambiar el máximo: regenera la lista de `ports:` del compose, ajusta `RADIO_PUERTO_MAX` y `RADIO_MEM_LIMIT` (unos 200 MB por emisora al aire) en `infra/radio/.env`, y recrea Liquidsoap. **Esto corta todas las emisoras 10–20 s.**

## 7. Actualizar el código
1. En la Mac: commit y `git push` a `main`.
2. En el VPS: `scripts/desplegar.sh`. Baja `main` (`git merge --ff-only`) y reconstruye solo lo que cambió:
   `apps/api` → api, `apps/web` → web, `apps/panel` → panel, `packages/shared` o el lockfile → los tres,
   `apps/radio-api` → radio-api, `infra/prod/Caddyfile` → caddy (se recrea, ≈1 s).
   Desde la Mac, en un solo paso:
   ```
   ssh -i ~/.ssh/luz_cliente_ed25519 debian@77.216.195.175 'cd /opt/luz-del-tiempo && scripts/desplegar.sh'
   ```
3. Si cambió `infra/radio/liquidsoap/`, el script deja la imagen lista pero no la aplica (cortaría todas las emisoras 10–20 s).
   Para aplicarla: `scripts/desplegar.sh --con-corte-radio`. `--todo` reconstruye toda la app.

## 8. Límites y memoria
- RAM: 8 GB. Cada emisora al aire usa unos 200 MB en Liquidsoap. Con 20 emisoras el tope es `RADIO_MEM_LIMIT=4g`. `radio-api` tiene 256 MB.
- Swap de 2 GB para los picos. Hoy se esperan 6 emisoras o menos al aire a la vez.

## 9. Copias de seguridad
- Automática: la API hace una copia diaria a las 03:00 (hora de La Paz) y guarda 14 días en el volumen `api_respaldos`. Incluye la base, la configuración de la radio y las fotos (`uploads/`), sin audios ni instaladores del emisor.
- Descarga: Panel → Sistema → Descargar. Guárdala en tu PC.
- Audios: no están en la copia. Hay que copiar `/opt/luz-radio/data/music` aparte, por ejemplo: `rsync -av debian@77.216.195.175:/opt/luz-radio/data/music/ ./respaldo-music/`.
- Copia fuera del servidor: pendiente, ver `docs/PENDIENTES-PRODUCCION.md`.

## 10. Verificación
1. `docker compose ps` en los dos proyectos: todo `healthy` o `running`.
2. `https://<DOMINIO>`, `https://<PANEL_DOMINIO>` y `https://<API_DOMINIO>` cargan. El panel deja entrar con su usuario.
3. En el panel, crea una emisora y comprueba `curl -I http://77.216.195.175:<base>/<mount>` (responde 200 con la emisora al aire).
4. HLS: `https://<RADIO_DOMINIO>/hls/<slug>/live.m3u8` responde.
5. Un locutor (BUTT u OBS) conecta al puerto `base+5` y entra al aire.
6. `nc -zv 77.216.195.175 <base+4>` desde fuera falla.
7. Panel → Sistema: las tareas están corriendo y se puede descargar una copia.
