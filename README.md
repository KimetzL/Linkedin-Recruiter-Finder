# LinkedIn Recruiter Finder

> **Extensión de Google Chrome (Manifest V3)** diseñada para detectar, extraer y gestionar automáticamente ofertas de empleo en LinkedIn que muestran al recruiter o equipo de contratación, con modo **Auto-Pilot**, **extracción inteligente de salarios**, **modal de detalle** y **backup CSV/JSON**.

![Manifest V3](https://img.shields.io/badge/Chrome_Extension-Manifest_V3-0a66c2?logo=googlechrome&logoColor=white)
![JavaScript](https://img.shields.io/badge/Language-Vanilla_JavaScript-f7df1e?logo=javascript&logoColor=black)
![Version](https://img.shields.io/badge/Version-1.2.0-22c55e)
![License](https://img.shields.io/badge/License-MIT-green)

---

## ✨ Características Principales

- 🤖 **Detección Automática en Tiempo Real:** Analiza el DOM de LinkedIn Jobs mediante `MutationObserver` y escaneo periódico para detectar bloques del equipo de contratación (*Meet the hiring team*, *Anunciante del empleo*), filtrando falsos positivos como sugerencias de red o alumni.
- 🚀 **Modo Auto-Pilot Inteligente:**
  - Recorre de forma autónoma las ofertas de la lista de resultados (`/jobs/search/` y `/jobs/search-results/`), una a una y sin abandonar la vista dividida.
  - Control de velocidad configurable (*Seguro 3.0s*, *Normal 2.0s*, *Rápido 1.2s* con *jitter* aleatorio) y límite máximo de ofertas por sesión.
  - Manejo de listas virtualizadas mediante scroll físico controlado y **paginación automática** hasta el final de la búsqueda.
- 💰 **Motor Dual de Extracción de Salario:**
  - Prioridad 1: Cabecera superior (*Top Card*) de LinkedIn (ej. `72,3K USD/yr - 75K USD/yr`, `45 USD/hr - 50 USD/hr`).
  - Prioridad 2: Descripción de la oferta con normalización Unicode (`NFKD`, compatible con negritas matemáticas como `𝗦𝗮𝗹𝗮𝗿𝘆`), soporte de rangos con guion/em-dash (`$60,000–$70,000`), `Up to $X` y normalización automática de unidad (`/hr` o `/yr`).
- 📌 **Panel Lateral Integrado (Side Panel API):**
  - Métricas en vivo: ofertas guardadas, empresas distintas y ofertas añadidas hoy.
  - Buscador instantáneo por recruiter, empresa, puesto o ubicación.
  - Tarjetas con acceso directo al **perfil del recruiter**, **mensaje directo** (si está habilitado), **oferta en LinkedIn**, salario y fecha.
- 📋 **Modal de Detalle y "Copiar todo":**
  - Vista completa con la descripción íntegra (*Acerca del empleo*), metadatos y un botón **Copiar todo** para pegar la ficha formateada en Notion, CRM o notas.
- 📥 **Exportación CSV y Backup JSON con Deduplicación:**
  - **CSV** compatible con Excel y Google Sheets (con BOM UTF-8).
  - **Backup JSON** completo (exportar e importar) con deduplicación automática por `jobId` para migrar o restaurar tu base de datos entre ordenadores sin duplicar ofertas.
- 🗑️ **Confirmación Modal y Notificaciones:** Modales de seguridad para borrado individual o masivo y *toasts* discretos al guardar un nuevo contacto.

---

## 🏗️ Arquitectura y Retos Técnicos

```text
LinkedIn DOM ──► content/ (salary-extractor, job-parser, autopilot, content.js)
                        │
                        ▼  chrome.runtime messages
                 background.js (Service Worker + chrome.storage.local)
                        │
                        ▼  state sync & commands
                 sidepanel/ (UI reactiva, filtros, CSV/JSON, orquestador Auto-Pilot)
```

### Retos técnicos resueltos
1. **Listas virtualizadas de LinkedIn:** LinkedIn solo mantiene montadas en el DOM unas pocas tarjetas visibles. El Auto-Pilot combina identificación por URN/Job ID numérico, scroll físico acotado al contenedor real de la lista (evitando `window.scrollBy`) y eventos sintéticos `scroll`/`wheel` para activar la carga diferida.
2. **Deduplicación sin falsos positivos por título:** En búsquedas amplias muchas ofertas comparten el mismo título exacto. El parser extrae el Job ID desde atributos (`data-occludable-job-id`, `data-chameleon-result-urn`, URNs `jobPosting:...`) y jerarquía DOM para procesar cada oferta una a una sin saltos.
3. **Navegación segura en SPA:** Al seleccionar tarjetas desde código, se interactúa con los contenedores `div[role="button"]`/`li` y se interceptan clicks accidentales sobre enlaces `<a>` para actualizar el panel derecho sin provocar recargas de página completa.

---

## 📁 Estructura del Proyecto

```text
Linkedin/
├── content/
│   ├── salary-extractor.js  # Motor dual de extracción y normalización de salarios
│   ├── job-parser.js        # Extracción de recruiter, metadatos y descripción
│   └── autopilot.js         # Actor de Auto-Pilot (tarjetas, scroll virtual, paginación)
├── icons/                   # Iconos PNG y SVG en 16, 48 y 128 px
├── sidepanel/
│   ├── sidepanel.html       # Estructura del Side Panel y modales nativos <dialog>
│   ├── sidepanel.css        # Tema oscuro, badges y diseño responsivo
│   └── sidepanel.js         # Lógica UI, filtros, CSV/JSON y orquestador Auto-Pilot
├── background.js            # Service Worker (persistencia, deduplicación y relay)
├── content.js               # Orquestador principal y MutationObserver
├── manifest.json            # Configuración Chrome Extension Manifest V3
├── .gitignore
└── README.md
```

---

## 🚀 Instalación en Modo Desarrollador

1. Clona o descarga este repositorio:
   ```bash
   git clone https://github.com/KimetzL/linkedin-recruiter-finder.git
   ```
2. Abre Google Chrome (o cualquier navegador basado en Chromium) y entra en:
   ```text
   chrome://extensions/
   ```
3. Activa el **Modo de desarrollador** en la esquina superior derecha.
4. Pulsa **"Cargar descomprimida"** (*Load unpacked*) y selecciona la carpeta del proyecto.
5. Fija el icono de la extensión en la barra de Chrome y haz clic para abrir el **Panel Lateral**.

---

## 💡 Cómo Usarla

1. Abre el **Panel Lateral** haciendo clic en el icono de la extensión.
2. Entra en **LinkedIn Jobs** y realiza cualquier búsqueda de empleo.
3. **Modo manual:** al navegar por ofertas que muestren recruiter visible, se guardarán automáticamente con una notificación en pantalla.
4. **Modo Auto-Pilot:** configura el retardo y el límite de ofertas en el panel y pulsa **Auto-Pilot** para que recorra la lista y cambie de página automáticamente.
5. Usa **Info** para ver la descripción completa o copiar la ficha, y los botones superiores para exportar a **CSV** o hacer backup/importación en **JSON**.

---

## 🛠️ Tecnologías Utilizadas

- **Chrome Extensions Manifest V3** (`sidePanel`, `storage`, `tabs`, `runtime`)
- **Vanilla JavaScript (ES2022)** sin dependencias externas ni *bundlers*
- **HTML5 & CSS3** (`<dialog>` nativo, variables CSS, animaciones)

---

## 📄 Licencia

Este proyecto está bajo la Licencia [MIT](https://opensource.org/licenses/MIT).
