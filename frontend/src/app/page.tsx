import { Header } from "@/components/header";

export default function Home() {
  return (
    <>
      <Header />
      <main id="main" tabIndex={-1} className="frame grid items-center">
        <div className="copy">
          <h1>Room visualization</h1>
          <p>
            Tools for previewing paint, flooring and lighting in your room
            photos are not yet available.
          </p>
        </div>
        <div aria-hidden="true" className="elevation" />
      </main>
    </>
  );
}
