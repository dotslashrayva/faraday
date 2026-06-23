import { useEffect, useState } from "react";
import { nanoid } from "nanoid";

const STORAGE_KEY = "chat_username";
const ANIMALS = [
  "wolf",
  "hawk",
  "bear",
  "bull",
  "eagle",
  "falcon",
  "shark",
  "whale",
  "fox",
  "owl",
  "panda",
  "otter",
];

const generateUsername = () => {
  const word = ANIMALS[Math.floor(Math.random() * ANIMALS.length)];
  const id = nanoid(5);

  return `anonymous-${word}-${id}`;
};

export function useUsername() {
  const [username, setUsername] = useState("");

  useEffect(() => {
    const main = () => {
      const stored = localStorage.getItem(STORAGE_KEY);

      if (stored) {
        setUsername(stored);
        return;
      }

      const generated = generateUsername();
      localStorage.setItem(STORAGE_KEY, generated);
      setUsername(generated);
    };

    main();
  }, []);

  return { username };
}
