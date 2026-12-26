import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import { Provider } from "./store";
import "./styles.css";
import { Mark } from "./ui";

const Center = ({ children }: { children: React.ReactNode }) => <div className="grid min-h-dvh place-items-center p-6 text-center"><div>{children}</div></div>;
createRoot(document.getElementById("root")!).render(
  <BrowserRouter>
    <Provider
      fallback={<Center><div className="drift mx-auto w-fit"><Mark size={72} /></div><p className="display mt-6 text-2xl text-brand" role="status">Make a Wish. Find Your Dish.</p></Center>}
      failed={(retry) => <Center><h1 className="text-3xl">We can't reach the kitchen</h1><p className="mt-3 text-mute">Twiggy Genie's server isn't answering. Please try again in a moment.</p><button className="btn btn-main mt-6" onClick={retry}>Try again</button></Center>}
    ><App /></Provider>
  </BrowserRouter>,
);
