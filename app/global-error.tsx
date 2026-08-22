"use client";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body>
        <main
          style={{
            minHeight: "100vh",
            display: "grid",
            placeItems: "center",
            padding: 32,
            fontFamily: "system-ui, sans-serif",
            color: "#1f2a24",
            background: "#f6f7f4",
          }}
        >
          <section
            style={{
              maxWidth: 520,
              width: "100%",
              border: "1px solid #d9ded6",
              borderRadius: 8,
              padding: 24,
              background: "#fff",
            }}
          >
            <div
              style={{
                marginBottom: 10,
                fontSize: 12,
                fontWeight: 700,
                textTransform: "uppercase",
                color: "#9b2f2f",
              }}
            >
              Render failed
            </div>
            <h1 style={{ margin: "0 0 10px", fontSize: 24, lineHeight: 1.2 }}>
              Arka could not start this view.
            </h1>
            <p style={{ margin: "0 0 18px", fontSize: 14, lineHeight: 1.55 }}>
              {error.message || "The app hit an unexpected rendering error."}
            </p>
            <button type="button" onClick={reset}>
              Try again
            </button>
          </section>
        </main>
      </body>
    </html>
  );
}
