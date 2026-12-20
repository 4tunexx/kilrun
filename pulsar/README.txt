Kilrun Pulsar - anti-cheat for Ranked
=====================================

1. Unzip and run Kilrun-Pulsar.exe. A small window opens.
2. In Kilrun open the Pulsar panel and press "Link this PC" to get an 8-character code.
3. Type the code into Pulsar. You only do this once per PC.
4. Keep Pulsar running while you play Ranked. Closing or minimising the window hides it to the tray
   (the K-in-a-shield icon by the clock) and it keeps protecting you. Quit from the tray menu.

Turn on "Start with Windows" in the app so it is always ready.

What it does: every 15 seconds it checks which programs are running and tells Kilrun if any cheat
tools or debuggers (Cheat Engine, x64dbg, injectors...) are open.
What it does not do: read game memory, take screenshots, scan your files, or install a driver.
Only the names of blocked programs it finds are sent.

Windows may show a SmartScreen warning because the program is not code-signed yet:
choose "More info" -> "Run anyway".

Remove it: turn off "Start with Windows", quit from the tray, delete the exe and the folder %APPDATA%\KilrunPulsar.
