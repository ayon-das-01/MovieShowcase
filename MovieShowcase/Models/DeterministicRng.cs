using System.Security.Cryptography;
using System.Text;

namespace MovieSpa.Services;

public static class DeterministicRng
{
    public static ulong DeriveStreamSeed(ulong baseSeed, string locale, int globalIndex, string streamTag)
    {
        var payload = $"{baseSeed}|{locale}|{globalIndex}|{streamTag}";
        var hash = SHA256.HashData(Encoding.UTF8.GetBytes(payload));
        return BitConverter.ToUInt64(hash, 0);
    }

    public static Random CreateRandom(ulong streamSeed)
    {
        var mixed = unchecked((int)(streamSeed ^ (streamSeed >> 32)));
        return new Random(mixed);
    }

    public static int SampleProbabilisticCount(double average, Random rng, int maxCount = 10)
    {
        var clamped = Math.Clamp(average, 0.0, maxCount);
        var whole = (int)Math.Floor(clamped);
        var fraction = clamped - whole;
        var extra = rng.NextDouble() < fraction ? 1 : 0;
        return Math.Min(maxCount, whole + extra);
    }
}