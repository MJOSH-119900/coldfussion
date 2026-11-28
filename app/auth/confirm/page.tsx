import AuthEmailConfirmPage from './AuthEmailConfirmPage';

export default async function AuthConfirmPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
    const params = await searchParams;
    return <AuthEmailConfirmPage
        tokenHash={typeof params.token_hash === 'string' ? params.token_hash : ''}
        type={typeof params.type === 'string' ? params.type : ''}
        redirectTo={typeof params.redirect_to === 'string' ? params.redirect_to : ''}
    />;
}
