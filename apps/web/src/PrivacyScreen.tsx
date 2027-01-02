import { linkTo } from "./router";
import { TopLayout } from "./ui/Chrome";

export function PrivacyScreen() {
  return (
    <TopLayout active="privacy" className="account-page" column>
      <div className="screen">
        <header>
          <h1 className="page-title">Privacy</h1>
          <p className="muted">Last updated 1 January 2027</p>
        </header>
        <article className="panel prose">
          <p>
            Whizard is a free quiz game. This page explains, in plain words, what it stores and why.
            It doesn’t show ads, sell data or use tracking cookies.
          </p>

          <h2>Playing as a guest</h2>
          <p>
            You only give a nickname. It lives in the room while you play, and the room is deleted
            about 30 minutes after everyone leaves. Your browser also keeps a random ID, your
            nickname and your avatar, so you can rejoin after a reload. If you’ve signed in, it also
            keeps which username and sign-in way it last used, to remind you. An avatar you make is
            a list of the parts you picked, drawn on your device; no photo is ever taken or
            uploaded.
          </p>
          <p>
            When a game finishes, its result is saved with that random ID for 7 days. That’s so the
            game can move to your account if you sign up. After 7 days the ID is removed. Games
            where nobody had an account are then deleted; otherwise only your nickname stays, so the
            other players’ history still makes sense.
          </p>
          <p>
            You can play one game without an account. To remember that you’ve had it, Whizard keeps
            a one-way code made from that random ID, and the date. The code can’t be turned back
            into the ID or matched to you, and it isn’t deleted.
          </p>
          <p>
            So you don’t get the same questions again, the ID of each question you’re asked (and
            each Word Rush word) is kept with that random ID (or your account, if you have one) for
            60 days, then deleted. If you report a question, the report (just the reason you picked)
            is kept with the same ID for up to a year, so each person counts once.
          </p>

          <h2>With an account</h2>
          <ul>
            <li>Your username, the name you choose and your settings.</li>
            <li>
              Your passkeys’ public keys. These can only check a sign-in; they can’t be used to sign
              in. Whizard never sees your fingerprint, face or PIN.
            </li>
            <li>
              If you sign in with Google or link a Google account: Google’s ID for that account and
              its email address, shown in your settings so you know which one is linked. Whizard
              gets only your name and email from Google, never your password, and uses them only to
              sign you in. Unlinking Google, or deleting your account, removes them.
            </li>
            <li>
              If you’re invited to join Whizard’s staff by email: that address, kept only until the
              invite is used, cancelled or 7 days old. The email is sent through Resend.
            </li>
            <li>
              A sign-in cookie, which lasts up to 60 days. It’s used only to keep you signed in.
            </li>
            <li>
              Results of the games you finish: the category, level, placing, score and how many you
              got right. Other players see your placing and score, never which answers you got
              right.
            </li>
            <li>
              If you turn on pings: the address your browser gives Whizard for sending you
              notifications, your quiet hours and your time zone. Turning pings off on a device, or
              signing out, removes that device’s address.
            </li>
            <li>
              Your friends, friend requests and groups. Friends and fellow group members can see
              your record against them and your place on group leaderboards.
            </li>
            <li>
              Your name, avatar and number of wins are shown on the{" "}
              <a className="btn-link" {...linkTo("/leaderboard")}>
                public leaderboard
              </a>{" "}
              when you win games with friends.
            </li>
          </ul>
          <p>
            Your username is public to people you play with, so they can find you. Accounts are for
            people aged 13 and over.
          </p>

          <h2>Tests by link</h2>
          <p>
            If you take a test from a link, Whizard stores the name you type, your answers, your
            score, when you started and finished, and how often and how long you left the page. The
            person who made the test sees all of it, and can download it. It’s kept until they
            delete your result, the test or their account. Your browser also keeps your answers for
            that test, so a reload doesn’t lose them.
          </p>

          <h2>Your country</h2>
          <p>
            A room you make starts with questions and faces for your country: the one you pick in
            Settings, which is remembered on your device, or else the one Cloudflare works out from
            your connection. Everyone in the room can see which countries it’s set to, and you can
            change them.
          </p>

          <h2>Visitor stats</h2>
          <p>
            To count visitors, your browser keeps another random ID, used for nothing else. So that
            a private window or cleared storage doesn’t count you twice, the server also makes a
            one-way code from your network address and browser type. It’s scrambled with a secret
            key so it can’t be turned back into your address, and it’s deleted 30 days after your
            last visit; your IP address itself is never stored. These, with the first and last day
            you visited, tell a return visit from a new visitor. Everything else is a daily total:
            pages viewed, rooms made, games played, and, for new visitors only, the site you came
            from, your country (worked out by Cloudflare) and whether you’re on a phone, tablet or
            computer. Some of these totals, such as games played and the share of visitors from each
            country, are shown on the public{" "}
            <a className="btn-link" {...linkTo("/stats")}>
              stats page
            </a>
            . None of it is linked to your nickname, games or account.
          </p>
          <p>
            To count unique and returning players, the server notes each day you start a game,
            stored against your account or your browser’s guest ID and kept for 400 days. Whizard’s
            admins also see a short feed of recent events, like “a room was created” or “a game
            finished”, with no names in it; each entry is deleted after 7 days.
          </p>

          <h2>What admins can see</h2>
          <p>
            Whizard’s admins can see the list of accounts, with each one’s username, name, sign-up
            date, number of games and wins, and the last day it played. They can see rooms that are
            open right now, with the nicknames everyone in the room already sees; a room drops off
            the list as soon as it closes. To deal with abuse, an admin can close a room, suspend an
            account (it’s signed out and can’t sign in until it’s let back in) or delete it. Every
            one of those actions is recorded. For each question, admins also see how many players
            got it right and which wrong answers were picked, as totals with nothing about who
            answered.
          </p>
          <p>
            Names people choose (room nicknames, account names and group names) are checked against
            a list of words that aren’t allowed, and kept for 7 days so admins can look over them,
            with the room code or the account’s username. An admin can remove a player from a room,
            or reset an account or group name to a plain one.
          </p>
          <p>
            If you pay for Pro online, the payment company Bachs handles it and tells Whizard it
            went through. A payment made another way is recorded by an admin. Either way Whizard
            keeps your username, the amount, how you paid, a short note such as a transfer
            reference, and how long your Pro lasts. Whizard never sees your card or bank details. If
            you delete your account, the payment stays in the accounts without your username.
          </p>

          <h2>Your choices</h2>
          <p>
            On your account page you can download everything stored about you, or delete your
            account. Deleting removes your account, passkeys, linked Google account, sign-ins and
            settings straight away. Your rows in other players’ game history are kept as “Former
            player”, with nothing that links back to you.
          </p>

          <h2>Where it’s stored</h2>
          <p>
            Whizard runs on Cloudflare, which stores the data and handles the network traffic. Basic
            request logs are kept by Cloudflare for a few days to keep the service running.
          </p>

          <h2>Photos</h2>
          <p>
            The photographers behind the faces in Whose Eyes? are on the{" "}
            <a {...linkTo("/photo-credits")}>photo credits page</a>.
          </p>

          <h2>Questions</h2>
          <p>
            Open an issue on{" "}
            <a href="https://github.com/aristhegf/whizard/issues" rel="noreferrer">
              the project’s GitHub page
            </a>
            .
          </p>
        </article>
      </div>
    </TopLayout>
  );
}
