Put your own Arduino libraries here, one folder per library:

  lib/MyLib/library.json
  lib/MyLib/src/MyLib.h
  lib/MyLib/src/MyLib.cpp

PlatformIO finds them with no other setting when the espLadder helper builds the
firmware. In the library manifest use include ["MyLib.h"] and leave deps empty.
(The AI skill "espladder-library-manifest" writes these files for you when you
ask for a brand new library.)
