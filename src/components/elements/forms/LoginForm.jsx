import { useState, useEffect } from 'react';
import NextLink from '@/components/reuseable/links/NextLink';
import Button from 'react-bootstrap/Button';
import { useRouter } from 'next/navigation';
import { signIn, signOut, getCsrfToken, getSession } from 'next-auth/react';
import { loginValidator } from '../../../../validator/loginValidator';
import { validate } from '../../../../validator/validator';
import { useSecure } from '../../../../hooks/useSecure';
import { signInChatWithCustomToken } from '../../../../firebase/chatSignIn';
import LoadingButton from '../button';

const LoginForm = () => {
  const [validationError, setValidationError] = useState({});
  const [fields, setFields] = useState({ email: '', password: '' });
  const [visiblePassword, setVisiblePassword] = useState(false);
  const [csrfToken, setCsrfToken] = useState('');
  const { handleError, error } = useSecure();
  const router = useRouter();

  useEffect(() => {
    getCsrfToken().then(setCsrfToken);
  }, []);

  const handleSubmit = async (e) => {
    setValidationError({});

    const validationResult = validate(fields, loginValidator.rules);
    if (validationResult.hasError) {
      setValidationError(validationResult.errors);
      return;
    }

    const result = await signIn('credentials', {
      redirect: false,
      email: fields.email,
      csrfToken,
      password: fields.password
    });

    if (!result?.ok) {
      handleError(result.error);
      return;
    }

    const urlParams = new URLSearchParams(window.location.search);
    const returnUrl = urlParams.get('returnUrl');

    const updatedSession = await getSession();
    const role = updatedSession?.user?.role;

    if (role === 'engineer') {
      await signOut({ redirect: false });
      handleError('Engineer accounts sign in through the Snatchi mobile app. Web access is not available for this account.');
      return;
    }

    const dashboardPath = {
      admin: '/protected/admin/dashboard',
      integrator: '/protected/integrator/dashboard',
      guest: '/protected/guest/dashboard'
    }[role];

    const redirectPath = returnUrl ?? dashboardPath;
    if (!redirectPath) {
      await signOut({ redirect: false });
      handleError('This account does not have web access.');
      return;
    }

    await signInChatWithCustomToken();

    router.push(redirectPath);
  };

  return (
    <div>
      <h2 className="mb-3 text-start">Welcome Back</h2>
      <p className="lead mb-3 text-start">Fill your email and password to sign in.</p>

      <form className="text-start mb-3" onSubmit={handleSubmit}>
        {error && (
          <div className="alert alert-danger alert-icon alert-dismissible fade show" role="alert">
            <i className="uil uil-times-circle" />
            {error}
            <button type="button" className="btn-close" data-bs-dismiss="alert" aria-label="Close" />
          </div>
        )}

        <div className="form-floating mb-4">
          <input
            type="email"
            aria-details="Email address"
            aria-label="Email"
            value={fields.email}
            id="email"
            placeholder="Email"
            className={`form-control ${validationError.email ? 'is-invalid' : ''}`}
            onChange={(e) => setFields({ ...fields, email: e.target.value })}
          />
          <label htmlFor="email">Email</label>
          {validationError.email && <div className="invalid-feedback">{validationError.email.message}</div>}
        </div>

        <div className="form-floating password-field mb-4">
          <input
            value={fields.password}
            aria-label="Password"
            aria-live="polite"
            id="loginPassword"
            placeholder="Password"
            className={`form-control ${validationError.password ? 'is-invalid' : ''}`}
            type={visiblePassword ? 'text' : 'password'}
            onChange={(e) => setFields({ ...fields, password: e.target.value })}
          />
          <span
            className="password-toggle"
            onClick={() => setVisiblePassword(!visiblePassword)}
            aria-label={visiblePassword ? 'Hide password' : 'Show password'}
          >
            <i className={`uil ${visiblePassword ? 'uil-eye-slash' : 'uil-eye'}`} />
          </span>
          <label aria-describedby="" htmlFor="password">
            Password
          </label>
          {validationError.password && <div className="invalid-feedback">{validationError.password.message}</div>}
        </div>

        <div className="d-flex align-items-center justify-content-between">
          <div className="row w-100">
            <div className="col-md-9 col-lg-9">
              <LoadingButton type="button" onClick={() => handleSubmit()}>
                Sign In
              </LoadingButton>
            </div>
            <div className="col-md-3 col-lg-3 mt-2 mt-md-0">
              <Button
                aria-description=""
                aria-label=""
                variant="outline-secondary"
                className="rounded-pill"
                onClick={() => router.push('/')}
              >
                Go Back
              </Button>
            </div>
          </div>
        </div>
      </form>

      <p className="mb-1">
        <NextLink title="Forgot Password?" href="/forgotPassword" className="hover" />
      </p>
    </div>
  );
};

export default LoginForm;
