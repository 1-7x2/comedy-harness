// In place of words.cs where Windows' own text recognition cannot be built in. The app then reads the words the slower
// way (lib/vision/ocr.js).
using System;
using System.Collections.Generic;

namespace ComedyComputer
{
    internal static class Words
    {
        public static Dictionary<string, object> Read(Dictionary<string, object> args)
        {
            throw new Exception("Text recognition is not part of this helper");
        }
    }
}
