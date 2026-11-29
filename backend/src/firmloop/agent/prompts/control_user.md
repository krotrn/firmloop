{#-
Variables (all required):
  text: str   the user's command; goes through the `untrusted` filter inside its tag
-#}
<request>
{{ text | untrusted }}
</request>
