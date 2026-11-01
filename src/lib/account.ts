// Account settings: profile edits and the home page layout.
import { ceflix } from "./api";

export type EditableProfile = {
  username?: string;
  email?: string;
  fname?: string;
  lname?: string;
  phone?: string;
  bio?: string;
  profile_pic?: string;
};

/** Saves name, phone and bio. The API expects all four on every update. */
export const updateProfile = (
  token: string,
  fields: { fname: string; lname: string; phone: string; bio: string },
) =>
  ceflix("user/profile", {
    method: "PATCH",
    body: { ...fields, token },
    token,
  });

/** Uploads a new profile picture; resolves to its URL. */
export const updateProfilePicture = (token: string, dataUrl: string) =>
  ceflix("user/profile/picture", {
    method: "PATCH",
    body: { token, image: dataUrl },
    token,
  }).then((j) => String(j?.data ?? ""));

// --- Home page layout --------------------------------------------------------

export type HomeSectionPreference = {
  section_key: string;
  title: string;
  description: string;
  personalized: boolean;
  is_hidden: boolean;
  sort_order: number;
  customized: boolean;
};

export const getHomeLayout = (token: string) =>
  ceflix("home-layout", { method: "POST", body: { token }, token }).then(
    (j): HomeSectionPreference[] => (Array.isArray(j?.data) ? j.data : []),
  );

/** Order is taken from array position, so send the list as arranged. */
export const saveHomeLayout = (
  token: string,
  sections: { section_key: string; is_hidden: boolean }[],
) =>
  ceflix("home-layout/update", {
    method: "POST",
    body: { token, sections },
    token,
  });

export const resetHomeLayout = (token: string) =>
  ceflix("home-layout/reset", { method: "POST", body: { token }, token });
