# Scrapling Studio

[中文](../README.md) · [Download the latest Windows ZIP](https://github.com/ricadoj/Scrapling-Studio/releases/latest)

A Chinese-language Windows workbench for exploring public webpages, selecting repeated elements and exporting structured data. It uses [Scrapling](https://github.com/D4Vinci/Scrapling) and [Playwright](https://playwright.dev/python/). This is an independent community project.

![Local gallery selection](workbench.png)

## Quick start

1. Install Microsoft Edge and Python 3.10 or 3.11 on Windows. Enable the Python launcher or add Python to PATH.
2. Download the Windows ZIP, extract all files to a writable directory and run **Install.bat**. This requires an internet connection to install dependencies in a local virtual environment.
3. After the four local tests pass, run **Start.bat**. Keep the terminal open.
4. In the built-in gallery, choose **提取** (extract), click a landscape and select **提取同类** (extract similar). Expect six rows.
5. Click **导出** (export) and choose XLSX. Check `Data/exports/`.

The **浏览** (browse) tool follows links. **框选** (rectangle selection) reads visible DOM content. Complex interactions and authenticated sites may not work. Use only sites and resources you are permitted to access. Respect site rules and rate limits.

Projects, original rows, exports and logs stay under `Data/`. Keep this directory private. AI is optional. Review the prompt before sending anything to an external provider. See [security and privacy](../SECURITY.md).

If this helped with your first extraction, a **Star** is appreciated. [Report a bug](https://github.com/ricadoj/Scrapling-Studio/issues/new/choose) with a small, non-sensitive example.
