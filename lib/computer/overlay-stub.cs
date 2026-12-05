// No-op overlay stub so helper.cs builds and tests cleanly without overlay.cs.
using System;
using System.Collections.Generic;

namespace ComedyComputer
{
    public static class Overlay
    {
        public static void Start(Action<Dictionary<string, object>> emit)
        {
        }

        public static Dictionary<string, object> Handle(string cmd, Dictionary<string, object> args)
        {
            return null;
        }

        public static IntPtr[] Handles()
        {
            return new IntPtr[0];
        }

        public static void Stop()
        {
        }
    }
}
