# Protocolo Operativo del Proyecto (`Poké Vicio`)

Guía breve para el uso ordenado de las skills `/egm-*` (Elephant & Goldfish Model) y para resetear/sincronizar el repositorio local con el remoto.

---

## 1. Uso y Orden de las Skills `/egm-*`

El modelo **EGM** separa dos contextos:

- **Elephant (contexto persistente):** la conversación principal que recuerda decisiones e historia.
- **Goldfish (contexto limpio):** subagentes revisores sin historial previo para detectar huecos, ambigüedades o deriva sin sesgos.

### Flujo Principal (Diseño → Revisión → Implementación)

```mermaid
flowchart LR
    A["/egm-brainstorm"] --> B["/egm-draft"]
    B --> C["/egm-review"]
    C --> D["/egm-resolve"]
    D -->|"Re-auditar si aplica"| C
```

|    Orden     | Skill              | Para qué sirve                                                                                                                                    | Cómo se usa                                                                                       |
| :----------: | :----------------- | :------------------------------------------------------------------------------------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------ |
|    **1**     | `/egm-brainstorm`  | Convertir una idea en un brief conceptual / RFC mediante preguntas y refinamiento.                                                                | Invocar al inicio de una feature o refactor grande antes de escribir código o diseñar en detalle. |
|    **2**     | `/egm-draft`       | Redactar el documento de diseño sección por sección a partir del brief o notas previas.                                                           | Invocar cuando ya hay alineación sobre requisitos y solución.                                     |
|    **3**     | `/egm-review`      | Orquestar la revisión Goldfish en 5 etapas (_Zoom Out_, _Comprehension_, _Design Critique_, _Intermediate Zoom Out_, _Implementation Readiness_). | Elegir modo interactivo (paso a paso) o reporte consolidado (`consolidated_review_report.md`).    |
|    **4**     | `/egm-resolve`     | Evaluar hallazgos (`PROPOSE FIX`, `CONTEST`, `ESCALATE`, `DECLINE`) en el contexto principal y aplicar correcciones aprobadas.                    | Invocar tras `/egm-review` (ej. `/egm-resolve auto accept` o revisando ítem por ítem).            |
| **Opcional** | `/egm-review-loop` | Ejecutar un ciclo automatizado de revisión antagónica y remediación sobre docs, READMEs o planes.                                                 | Útil cuando querés auditar y pulir un documento existente en bucle hasta dejarlo limpio.          |

### Skills de Mantenimiento Documental

| Skill               | Para qué sirve                                                                        | Cuándo usarla                                                  |
| :------------------ | :------------------------------------------------------------------------------------ | :------------------------------------------------------------- |
| `/egm-bootstrap`    | Generar archivos `README.md` de directorio a lo largo de un subárbol del repositorio. | Al incorporar módulos o carpetas nuevas sin índice documental. |
| `/egm-drift-report` | Detectar deriva (_drift_) entre documentos de diseño/`README.md` y el código real.    | Periódicamente o después de cambios estructurales importantes. |

---

## 2. Revisión de Código (`/code-review` y `/code-review-loop`)

```mermaid
flowchart LR
    A["Cambios listos"] --> B["/code-review (Standards + Spec)"]
    B --> C{"¿0 hallazgos?"}
    C -->|"No (máx. 5 ciclos)"| D["Fixes + tests / check"]
    D --> B
    C -->|"Sí"| E["/safe-commit"]
```

| Skill               | Para qué sirve                                                                                                                                                                | Cuándo usarla                                                              |
| :------------------ | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------- |
| `/code-review`      | Revisa el diff desde un punto fijo (por defecto `HEAD`) en dos ejes paralelos: **Standards** (estándares del repo + smells de Fowler) y **Spec** (fidelidad al plan o issue). | Después de implementar una feature o fix antes de commitear.               |
| `/code-review-loop` | Ejecuta ciclos repetidos de `/code-review` + fixes + verificación rápida hasta que ambos ejes reporten **0 hallazgos** (máximo 5 iteraciones).                                | Cuando querés dejar un cambio completamente limpio sin iterar manualmente. |

---

## 3. Modernización Web y UI (`/modern-web-guidance`)

```mermaid
flowchart LR
    A["Tarea UI / CSS / JS"] --> B["search '<capacidad>'"]
    B --> C["retrieve '<id>'"]
    C --> D["Implementar + verificar"]
    E["Auditoría amplia"] --> F["legacy-scan --json"]
    F --> G["/plan de modernización"]
    G --> D
```

Skill obligatoria para consultar buenas prácticas modernas de HTML, CSS y JS del cliente (modales, `<dialog>`, popovers, tablas, _dark mode_, accesibilidad, CWV, sanitización, fechas/zonas horarias, animaciones).

- **Al empezar una tarea de UI/CSS:** pedir `/modern-web-guidance` para buscar la guía específica antes de escribir código o sumar dependencias.
- **Para auditar/modernizar código existente:** pedir una búsqueda amplia de patrones legados (`legacy-scan`) y luego un `/plan` con las mejoras aplicables.
- **No usar para:** backend (SQL, API), Docker, CI/CD ni configs de tooling.

---

## 4. Gobernanza y Mejoras con `/auditor`

### Actualizar `@francogp/auditor` y skills

- **Actualizar el motor `@francogp/auditor`:** ejecutar `npm run auditor:update` (actualiza el paquete y corre `auditor:fix` y `auditor phase=setup` automáticamente).
- **Ver si hay actualizaciones / changelogs:** pedirle al agente `"/auditor hay actualizaciones?"`.
- **Actualizar skills del proyecto (bloqueadas en `skills-lock.json`):** nunca editar `skills-lock.json` a mano; usar `npm exec --yes -- skills update -p -y` (o pedirle al agente `"/auditor actualizá las skills"`).

### Pedir mejoras y recomendaciones (cuando ya está todo en 0 errores y 0 warnings)

```mermaid
flowchart LR
    A["0 errores / 0 warnings"] --> B["auditor:config diff / review / mutation"]
    A --> C["Motores: discover -> inspect"]
    B --> D["Aprobar cambios / plan"]
    C --> D
    D --> E["apply / auditor:fix"]
    E --> F["npm run auditor"]
    F --> A
```

Una vez que `npm run auditor` pasa en verde, podés pedirle recomendaciones proactivas (no solo corrección de errores) usando los **asesores**, **análisis opt-in** y **motores de refactor**:

- **Endurecer configuración (`Config Ratchet`):**
  - `npm run auditor:config` / `npm run auditor:config diff` — Compara `.auditor/audit.config.ts` contra los defaults más estrictos y sugiere endurecimientos (consultar antes de `apply`).
- **Revisiones y calidad de tests (opt-in):**
  - `npm run auditor:review` — Genera un brief arquitectónico de cambios recientes (acoplamiento, contratos públicos, _blast radius_).
  - `npm run auditor:fallow:mutation` — Planifica pruebas de mutación para detectar código crítico sin aserciones reales que lo protejan.
  - `npm run auditor:dependencies` — Revisa pisos mínimos de librerías y oportunidades de actualización.
- **Motores de refactor interactivo (`discover` → `inspect` → `apply`):**
  - `npm run auditor:dupes` — Detectar y consolidar clones de código.
  - `npm run auditor:magic` — Extraer números mágicos a tokens SCSS/Vue.
  - `npm run auditor:motion` — Optimizar animaciones GSAP (`delayedCall`, transforms GPU).
  - `npm run auditor:o1` — Mejorar rutas calientes con `Set`/`Map`/`structuredClone`.
  - `npm run auditor:types` / `npm run auditor:domain` — Reforzar tipos de retorno, guards, catálogos `as const` y _branded types_.
  - `npm run auditor:hygiene` — Limpiar visibilidad y globales innecesarios.
- **Verificación de actualizaciones (solo lectura):** `npm run auditor:version` (y `npm run auditor:update` para aplicarlas).
- **Regla de oro:** nunca editar archivos satélite (`.fallowrc.json`, `vite.config.ts`, `.stylelintrc.json`, `tsconfig.json`) ni `node_modules/` a mano; todo cambio aprobado va en `.auditor/audit.config.ts` y se sincroniza con `npm run auditor:fix`.

---

## 5. Protocolo de Reset y Sincronización con el Remoto

Usar cuando el árbol de trabajo local tiene cambios descartables o quedó desincronizado y se necesita volver exactamente al estado de `origin/main`.

> [!WARNING]
> **Acción destructiva:** este comando descarta **todos** los cambios locales sin commitear y borra archivos/carpetas **no rastreados** (`git clean -fd`). Antes de ejecutarlo, verificá con `git status` que no haya trabajo que quieras conservar.

### Secuencia Estándar

**Windows (PowerShell):**

```powershell
# 1. (Recomendado) Inspeccionar qué se va a descartar o borrar
git status

# 2. Resetear cambios en archivos rastreados, limpiar archivos no rastreados y traer lo último online
git reset HEAD --hard ; git clean -fd ; git pull
```

**Linux / Bash:**

```bash
# 1. (Recomendado) Inspeccionar qué se va a descartar o borrar
git status

# 2. Resetear cambios en archivos rastreados, limpiar archivos no rastreados y traer lo último online
git reset HEAD --hard && git clean -fd && git pull
```

---

## 6. Protocolo de Instalación y Actualización de `@francogp/auditor`

```mermaid
flowchart LR
    A["npm run auditor:version"] --> B["npm run auditor:update"]
    B --> C["setup-windows.ps1 / setup-linux.sh"]
    C --> D["npm run auditor"]
    D -->|"Avisos de setup"| E["auditor:findings -- phase=setup"]
    E --> F["auditor:config"]
```

### Instalación o re-sincronización de entorno (tras clonar, `git pull` o actualizar `@francogp/auditor`)

**Windows (PowerShell):**

```powershell
.\setup-windows.ps1
```

**Linux / Bash:**

```bash
./setup-linux.sh
```

### Actualizar `@francogp/auditor` a la última versión

```powershell
# 1. Actualizar el paquete (ya ejecuta auditor:fix y auditor phase=setup automáticamente)
npm run auditor:update

# 2. (Recomendado) Si hubo cambios de Node/dependencias, re-ejecutar el setup del entorno
# Windows (PowerShell):
.\setup-windows.ps1
# Linux / Bash:
# ./setup-linux.sh

# 3. Verificar auditoría completa (solo si auditor:update reportó avisos, revisar con auditor:setup)
npm run auditor
```

- Si `auditor:setup` o `auditor` reportan problemas de configuración tras una actualización (por ejemplo, migraciones de esquema en `.auditor/audit.config.ts`), inspeccionarlos con:
  - `npm run auditor:findings -- phase=setup`
  - `npm run auditor:config` (para ver nuevas opciones recomendadas o endurecimientos)
