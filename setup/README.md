# Install on Windows x64

Install [Python 3.12 x64](https://www.python.org/downloads/windows/) and Microsoft Edge. Clone to a short writable path. Open PowerShell at the repository root.

1. Preview downloads with `.\setup\Setup.cmd --dry-run`. Allow several GB of free space for models, wheels and the environment.
2. Run `.\setup\Setup.cmd` for CPU or add `--backend cuda` for a compatible NVIDIA GPU. First setup needs network access. 
3. Run `.\setup\Doctor.cmd --probe` to verify model hashes, dependencies and imports. Repeat setup to repair missing files.
4. Double-click **Start here.cmd**. Keep the terminal open during use. Ctrl+C stops the server.

The ignored work directory contains the virtual environment, downloads, caches and any local simulation data. Keep it private. Source files and weights are distributed separately.
