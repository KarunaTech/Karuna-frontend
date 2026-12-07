import { useRouter } from 'next/router';
import { useRef, type FormEvent } from 'react';
import * as Store from '@/lib/store';
import { signIn } from '@/lib/session';
import { useToast } from '../Toast';
import { Roll } from '../ui';

export default function StaffLogin() {
  const router = useRouter();
  const toast = useToast();
  const username = useRef<HTMLInputElement>(null);
  const password = useRef<HTMLInputElement>(null);
  const demo = Store.staffList().slice(0, 4);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    try {
      const u = Store.login(username.current!.value, password.current!.value);
      signIn(u);
      toast(`Welcome, ${u.name}.`, 'success');
      router.push('/staff/appointments');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  return (
    <section className="container login-wrap">
      <form className="panel login" id="login-form" onSubmit={onSubmit}>
        <h2>Staff <em className="serif">sign in</em></h2>
        <p className="muted">For hospital front-desk staff and administrators.</p>
        <label className="field"><span>Username</span><input className="input" name="username" ref={username} autoComplete="username" required /></label>
        <label className="field"><span>Password</span><input className="input" name="password" ref={password} type="password" autoComplete="current-password" required /></label>
        <button className="btn btn-primary btn-block btn-lg" type="submit"><Roll>Sign in</Roll></button>
        <div className="demo-creds">
          <p className="small muted">Demo accounts — click to fill:</p>
          {demo.map((u) => (
            <button key={u.id} type="button" className="demo-acc" onClick={() => {
              username.current!.value = u.username;
              password.current!.value = u.username === 'admin' ? 'admin123' : 'staff123';
            }}>
              <b>{u.username}</b><span>{u.role === 'admin' ? 'All hospitals (admin)' : Store.hospital(u.hospitalId)?.name || ''}</span>
            </button>
          ))}
        </div>
      </form>
    </section>
  );
}
