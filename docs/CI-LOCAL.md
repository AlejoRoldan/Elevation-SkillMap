# CI local (ES-416)

Mientras GitHub Actions no arranque (la cuenta está bloqueada por facturación), este comando ejecuta en el equipo los jobs de [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) sobre un SHA exacto **fusionado con `main`**.

**No es el CI de GitHub.** No publica ningún estado ni cambia la protección de `main`: produce un informe que una persona lee antes de decidir.

## Requisitos

- Git y, en Windows, Git Bash.
- **Node de la misma versión mayor que pide `ci.yml`** (hoy 22). Si el `node` del sistema es otro, indica la carpeta con `--node-dir` o la variable `CI_LOCAL_NODE_DIR`.
- Acceso al registro de npm (instalación y auditoría de dependencias; Chromium en `a11y-guard`).
- No hace falta instalar Postgres: el comando descarga los binarios embebidos (la versión de `backend/package.json`) en la carpeta temporal.
- Memoria: corre **un job a la vez**. Conviene cerrar navegadores antes.

## Uso

Desde la raíz del repositorio:

Para un PR (prueba su head actual fusionado con `main`):

```
node scripts/ci-local/run.cjs --pr=<número> --node-dir=<carpeta de Node 22>
```

O un SHA exacto:

```
node scripts/ci-local/run.cjs --head=<sha o rama> --node-dir=<carpeta de Node 22>
```

| Opción | Efecto |
|---|---|
| `--pr=<n>` | Trae `refs/pull/<n>/head` de `origin` y prueba ese SHA (no se combina con `--head`) |
| `--head=<ref>` | Qué se prueba (por defecto `HEAD`). Se fusiona con `origin/main` en un worktree temporal; nada se publica |
| `--base=<ref>` | Base de la fusión (por defecto `origin/main`) |
| `--no-fetch` | No actualiza `origin/main` antes |
| `--jobs=a,b` | Solo esos jobs. **El resultado nunca es verde** (`PARCIAL`) |
| `--out=<carpeta>` | Dónde dejar el informe (por defecto, la carpeta temporal) |
| `--list` | Muestra el plan leído de `ci.yml` sin ejecutar nada |
| `--keep` | No borra el worktree temporal (para investigar) |

Salida: `0` verde en lo reproducible · `1` rojo o conflicto de fusión · `3` parcial · `4` revisión humana · `2` el comando no pudo ejecutarse (por ejemplo, `ci.yml` tiene algo que no sabe reproducir).

## Informe

`informe.md` (y `informe.json`) más la carpeta `registros/`, con la salida completa de cada paso. Incluye el head, el SHA de `main`, el árbol fusionado, las versiones de Node, npm, Postgres y sistema, y por cada paso el comando, el código de salida, la duración y el estado:

- `OK` · `FALLÓ` · `FALLÓ (no bloquea)` (paso con `continue-on-error`)
- `OMITIDO (no se ejecutó)`: un paso anterior falló. **Nunca cuenta como verde.**
- `NO REPRODUCIBLE`: no existe en local.
- `SUSTITUIDO`: `checkout` y `setup-node` (worktree limpio y comprobación de la versión).
- `OK con ADAPTACIÓN`: el texto del paso se cambió para Windows; el informe dice por qué.

Veredicto: **`VERDE EN LO REPRODUCIBLE`** solo si corrieron todos los jobs y ninguno que bloquea falló. `perf` no bloquea (como en `ci.yml`).

Para un PR, **pega `resumen-pr.md`**: lleva veredicto, los tres SHA, versiones, tabla por job, nombres de las pruebas fallidas, lo no reproducible y el resultado por paso. Se le quitan rutas del equipo, nombre de usuario, correos que no sean de prueba y cadenas con forma de secreto, y no incluye finales de registro. Es un filtro por patrones: **léelo antes de pegarlo**. `informe.md`, `informe.json` y los registros tienen rutas del equipo y no se pegan.

**El resumen vale para ese head y ese `main`**; si cualquiera cambia, hay que repetirlo.

## Comprobación adicional: mayúsculas (no está en `ci.yml`)

Windows no distingue mayúsculas en los nombres de archivo y Linux sí; esa diferencia ya tumbó producción. En cada corrida (también con `--jobs`) el job **`adicional-mayusculas`** revisa el árbol fusionado y **bloquea** si:

1. un `require`, `require.resolve`, `import`, `export … from`, `import()` o `@import` **relativo** de `backend/` o `frontend/` no coincide exactamente con una ruta de `git ls-files` (por mayúsculas, o porque no existe);
2. hay dos rutas versionadas (archivos o carpetas) que solo difieren en mayúsculas.

También se puede correr sola:

```
node scripts/ci-local/case-check.cjs
```

Límites: no ve rutas construidas en ejecución (`require('../' + nombre)`; las cuenta), ni lecturas con `path.join`/`fs`, ni `url()` de CSS. A un texto que solo menciona una importación (pruebas que comparan código fuente, comentarios al final de línea) no se le exige archivo, pero sí que no difiera en mayúsculas.

## Cómo se evita que se desfase de `ci.yml`

El comando **no copia los pasos**: lee el `ci.yml` del árbol fusionado y ejecuta cada bloque `run` con su texto exacto (`bash -e`, como GitHub). Los jobs o pasos nuevos de forma conocida entran solos. Cualquier cosa que no sabe reproducir (otra acción, `matrix`, `needs`, `shell`, una condición distinta de `always()`, expresiones `${{ }}`, otro servicio o imagen) **detiene el comando con código 2**.

Solo se cambian dos cosas: el puerto `127.0.0.1:5432` por el del clúster desechable, y el paso «Instalar Chromium y dependencias del sistema», atado a la huella de su texto original (si cambia, el comando se detiene).

```
node --test scripts/ci-local/ci-local.test.cjs
```

`ci.yml` todavía **no** ejecuta esa prueba (ES-416 no toca el workflow).

## Seguridad: ejecuta el código del PR en tu equipo

**El PR que se prueba se ejecuta tal cual, sin sandbox.** `npm ci` (sin `--ignore-scripts` en frontend, backend y a11y-guard), las pruebas y los servidores que levantan corren código del PR con los mismos permisos de quien lanza el comando, y con `HOME`/`USERPROFILE`/`APPDATA` visibles. El bloqueo de red cubre solo los procesos Node de los pasos de prueba, no los de instalación y auditoría.

- Úsalo **solo con PRs de ramas de confianza** (el equipo), nunca con ramas de terceros.
- Si hay dudas, ejecútalo en una cuenta de Windows sin credenciales o en Windows Sandbox.
- **Lánzalo desde una copia limpia de `main`**, no desde el checkout del PR: el árbol del PR aporta el código y el `ci.yml` que se prueban, pero el comando que juzga debe ser el de `main`.

## Quien juzga no puede ser juzgado por el mismo PR (REVISIÓN HUMANA, código 4)

El plan se lee del `ci.yml` del árbol fusionado **y también del de `main`**. El resultado **no es verde** (`REVISIÓN HUMANA`, salida 4, con el diff en el informe y en el resumen) si:

- el `ci.yml` fusionado es distinto, en lo que sea, del de `main`;
- el PR quita un job que `main` tiene (ese job cuenta como no ejecutado);
- el PR modifica `scripts/ci-local`;
- el comando que se está ejecutando difiere del de `main`, o `main` aún no lo tiene;
- un job no tiene ningún paso `run` (falla: no prueba nada).

Un fallo real sigue siendo `ROJO` (salida 1). Cambiar `ci.yml` o el comando exige que una persona lea el diff y decida; esa decisión no la toma el comando.

## Aislamiento

- Worktree temporal nuevo; al terminar se borra. No usa tu carpeta de trabajo ni ningún `.env`.
- Entorno por lista blanca: no pasan claves, `DATABASE_URL`, tokens ni ninguna otra variable de quien lanza el comando.
- Postgres nuevo por job, solo en `127.0.0.1`, con datos sintéticos de las propias pruebas; se borra.
- En los pasos de prueba, los procesos Node no pueden abrir conexiones TCP/TLS fuera de la propia máquina; los intentos quedan en el informe.
- Los pasos de instalación y auditoría sí usan el registro de npm (como en GitHub).

## Lo que NO es igual que en GitHub

- **Sistema:** Windows en vez de Ubuntu. El sistema de archivos no distingue mayúsculas; la comprobación adicional cubre los `require`/`import` relativos, **no** las lecturas con `path.join`/`fs`. Cambian también librerías y señales de proceso.
- **Postgres:** binarios embebidos de la misma versión mayor, no la imagen `postgres:17`; autenticación `trust` incluso donde CI usa contraseña; configuración regional y memoria distintas.
- **Chromium:** no se instalan las dependencias del sistema de Linux.
- **GitHub:** sin caché de Actions, sin token ni `permissions:`, y las anotaciones `::warning::` quedan como texto.
- **Red:** Chromium, Postgres y las consultas DNS no están aislados.
- **Rendimiento:** los tiempos dependen de la carga del equipo. Un fallo de rendimiento relativo con la máquina cargada se confirma repitiendo esa prueba sola, y **esa repetición no cambia el resultado del informe**.
