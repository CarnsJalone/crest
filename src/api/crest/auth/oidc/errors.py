"""What can go wrong talking to a provider, as a readable reason. Never holds a secret."""


class OidcError(Exception):
    """The provider could not be reached, answered wrongly, or refused us."""
