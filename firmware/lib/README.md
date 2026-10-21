Arduino libraries that are not PlatformIO packages live here, one folder per library:

  lib/MyLib/library.json
  lib/MyLib/src/MyLib.h
  lib/MyLib/src/MyLib.cpp

PlatformIO finds them with no other setting when the espLadder helper builds the firmware.

You normally do not put them here by hand. A library manifest can carry its own source in a "files"
block (the AI skill "espladder-library-manifest" writes it that way), and espLadder writes the folder
here for you when you add the manifest. Those folders hold a small .espladder-lib.json marker: inside
one, espLadder owns every file and the next paste of that manifest replaces them, so edit the manifest,
not the files. A folder without the marker is yours and is never touched without asking.

In the manifest use include ["MyLib.h"] and leave deps empty.
