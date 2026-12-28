import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { estMembreEquipe } from "@/lib/supabase/staff";

export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const path = request.nextUrl.pathname;
  const isStaffRoute = path.startsWith("/cuisine") || path.startsWith("/admin");
  const isLoginRoute = path === "/cuisine/login" || path === "/admin/login";

  if (isStaffRoute && !isLoginRoute && (!user || !(await estMembreEquipe(supabase)))) {
    const app = path.startsWith("/admin") ? "admin" : "cuisine";
    const url = request.nextUrl.clone();
    url.pathname = `/${app}/login`;
    return NextResponse.redirect(url);
  }

  return response;
}
