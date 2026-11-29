# Cranalisis

Aplicación web interactiva **100 % local** para resolver, analizar y visualizar sistemas de ecuaciones mediante métodos numéricos, pensada para el estudio de *Análisis de Software / Métodos Numéricos*.

## ¿Qué hace?

Permite ingresar sistemas de ecuaciones (o cargar ejemplos predefinidos), ejecutar los algoritmos paso a paso con notación matemática (KaTeX) y explorar gráficos interactivos (Plotly):

- **Factorización LU** (`#/lu`): descomposición directa de Doolittle con pivoteo parcial opcional.
- **Método de Jacobi** (`#/jacobi`): método iterativo simultáneo con diagnóstico de dominancia diagonal y reordenamiento de filas.
- **Gauss–Seidel y SOR** (`#/gauss-seidel`): actualización secuencial y sobrerrelajación sucesiva mediante el factor $\omega$.
- **Comparativa iterativa** (`#/comparar`): comparación entre Jacobi, Gauss–Seidel y SOR sobre un mismo sistema lineal, incluyendo barrido de $\omega$.
- **Newton–Raphson 2×2** (`#/newton`): resolución de sistemas no lineales con cálculo simbólico de la matriz Jacobiana y visualización de curvas implícitas.

## Requisitos locales

- **Node.js**: `>= 24.15.0 < 25`
- **npm**: `11.12.1` (incluido con Node.js 24 o gestionado mediante `packageManager`)

> No requiere conexión a internet ni servicios externos después de instalar las dependencias.

## Ejecución en local

1. Clona el repositorio e ingresa al directorio del proyecto:

```bash
git clone https://github.com/Herdes30254/Cranalisis.git
cd Cranalisis
```

2. Instala las dependencias de los workspaces (`backend` y `frontend`):

```bash
npm install
```

3. Inicia el servidor de desarrollo local:

```bash
npm run dev
```

Al iniciar, Vite mostrará en la terminal la URL local (por defecto `http://localhost:5173`).

## Otros comandos disponibles

| Comando | Descripción |
|---|---|
| `npm run build` | Compila `backend` y construye el bundle de producción de `frontend`. |
| `npm run preview` | Sirve localmente la versión compilada de producción. |
| `npm test` | Ejecuta las pruebas unitarias con Vitest en ambos workspaces. |
| `npm run typecheck` | Verifica los tipos de TypeScript en `backend` y `frontend`. |

## Estructura del proyecto

- `backend/` (`@cranalisis/backend`): núcleo numérico puro en TypeScript (algoritmos, validación segura de expresiones matemáticas, geometría y presets).
- `frontend/` (`@cranalisis/frontend`): interfaz en React 19, Vite, Tailwind CSS v4, KaTeX y Plotly.
