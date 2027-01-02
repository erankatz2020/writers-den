# The app's icon

A desk lamp over an open book, drawn in 3D with Blender. `build/icon.png` is the finished picture; electron-builder makes the Mac and Windows icons from it.

To draw it again (Python 3.11, with `pip install bpy==4.5.18 pillow`), from this folder:

    python lamp.py 1024 /tmp/lamp.png                # the scene; a smaller number is quicker, for trying things
    python tile.py /tmp/lamp.png ../build/icon.png   # cut to the rounded shape, with its shadow

`lamp.py` is the scene (lamp, book, desk, lights, camera), `lib.py` its shapes and materials.
