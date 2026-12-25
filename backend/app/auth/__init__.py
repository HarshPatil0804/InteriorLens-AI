"""Supabase Auth verification for the trusted owner context.

The verifier accepts only asymmetric, signed access tokens checked against the
configured project's JWKS endpoint. It never decodes tokens without verifying
them and never contacts a provider at import or startup time.
"""
