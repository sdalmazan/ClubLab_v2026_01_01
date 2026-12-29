# ClubLab Local CV Agent

Agente local en Python para generar archivos `tracking.json` (versión `1.0`) compatibles con el visor táctico 2D de **ClubLab** (`MatchVideoClient.tsx`), manteniendo el vídeo pesado (`.mp4`) siempre en tu ordenador y subiendo únicamente un JSON ligero (~50–200 KB) a `org_match_video_analyses`.

## Instalación rápida (Windows PowerShell)

```powershell
cd C:\Users\dieci\ClubLab\v2027_01_02\scripts\cv-local-agent
python -m venv .venv
.\.venv\Scripts\pip install -r requirements.txt
```

## Uso básico

### 1. Probar un corte concreto (recomendado para validar detección y colores)
```powershell
.\.venv\Scripts\python analyze_match.py `
  --video "C:\Users\dieci\Downloads\sd-almazan-vs-santa-marta-2026-05-10.mp4" `
  --match-id "5fec46d5-4a56-4dc5-afca-de70878d66b9" `
  --clip "1477:1492" `
  --sample-fps 5 `
  --output "output\test_15s.json"
```

### 2. Procesar las dos partes limpias (usando los tiempos del Paso 1 del wizard)
```powershell
.\.venv\Scripts\python analyze_match.py `
  --video "C:\ruta\al\partido.mp4" `
  --match-id "<uuid-del-partido>" `
  --halves "1434.84:4377.47,5267.16:7967.16" `
  --sample-fps 3 `
  --output "output\partido_tracking.json"
```

### 3. Calibración opcional de 4 puntos (homografía precisa)
Si la cámara fija muestra las 4 esquinas de una zona conocida (p. ej. el campo visible), pasa `--homography "x1,y1;x2,y2;x3,y3;x4,y4"` en píxeles (orden: sup-izq, sup-der, inf-der, inf-izq).

## Backend avanzado opcional (GPU NVIDIA / CUDA)
El núcleo usa `opencv-python-headless` + `numpy` (MIT/Apache, ligero y compatible con GTX 1050 2GB y CPU). Si más adelante usas un equipo con GPU de ≥6 GB VRAM puedes conectar adaptadores basados en `rfdetr` (Apache-2.0) o `supervision` sin cambiar el esquema de salida JSON v1.0.
