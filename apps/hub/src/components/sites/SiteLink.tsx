import Link from "next/link";
import type { ComponentProps } from "react";

/** A link to another search of Site Intelligence, from its query. */
export const SiteLink = ({ query, ...rest }: { query: string } & Omit<ComponentProps<typeof Link>, "href">) => <Link {...rest} href={`/sites?${query}`} />;
