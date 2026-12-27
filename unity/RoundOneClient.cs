using System;
using System.Collections;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Networking;

// Keep one instance alive across the login, waiting and gameplay scenes.
public sealed class RoundOneClient : MonoBehaviour
{
    const string Api = "https://qmaze-tech-defuse-api.onrender.com/coffin/";
    const string DeviceKey = "anjac.round1.install";
    [Serializable] class Credentials { public string team_id, pin, device_id; }
    [Serializable] class Session { public string session_id; }
    [Serializable] class Report : Session { public string event_id; }
    [Serializable] class Gate : Report { public int checkpoint; }
    [Serializable] public class Snapshot {
        public string session_id, role, team_id, team_name, phase, status, deadline, server_time, error;
        public int falls, cap, checkpoint, total, progress, remaining_seconds;
        public bool front_online, back_online, front_done, back_done;
    }
    [Serializable] class Ticket { public string token = ""; }
    public Snapshot Current { get; private set; }
    public event Action<Snapshot> Changed;
    public event Action<string> Failed;
    public bool Playing { get { return Current != null && Current.status == "playing"; } }
    public bool Front { get { return Current != null && Current.role == "front"; } }
    public float SecondsLeft { get { return Current == null ? 0 : Math.Max(0, Current.remaining_seconds - (Playing ? Time.realtimeSinceStartup - received : 0)); } }
    float received;
    string token;
    bool active;
    readonly Queue<KeyValuePair<string,string>> queue = new Queue<KeyValuePair<string,string>>();

    public void Login(string teamId, string pin) {
        if (active) return;
        string device = PlayerPrefs.GetString(DeviceKey, "");
        if (device.Length == 0) {
            device = Guid.NewGuid().ToString();
            PlayerPrefs.SetString(DeviceKey, device);
            PlayerPrefs.Save();
        }
        Current = null;
        queue.Clear();
        token = null;
        active = true;
        StartCoroutine(Loop(JsonUtility.ToJson(new Credentials { team_id=teamId, pin=pin, device_id=device })));
    }
    public void BodyFell() { if (Front) Send("penalty"); }
    public void ReachedCheckpoint(int number) { if (Front && Playing && number > Current.checkpoint && number <= Current.total) Send("checkpoint",number); }
    public void CrossedLine() { if (Playing && !(Front ? Current.front_done : Current.back_done)) Send("finish"); }
    public void AbortTeam() { Send("abort"); }
    void Send(string command, int number=0) {
        if (!active || !Playing) return;
        Report report = number>0 ? new Gate { checkpoint=number } : new Report();
        report.event_id = Guid.NewGuid().ToString();
        report.session_id = Current.session_id;
        queue.Enqueue(new KeyValuePair<string,string>(command,JsonUtility.ToJson(report)));
    }
    IEnumerator Loop(string login) {
        float poll = 0;
        while (active) {
            bool entering = token == null;
            bool reporting = !entering && queue.Count > 0;
            if (!entering && !reporting && Time.realtimeSinceStartup < poll) { yield return null; continue; }
            string cmd = entering ? "login" : reporting ? queue.Peek().Key : "heartbeat";
            string body = entering ? login : reporting ? queue.Peek().Value : JsonUtility.ToJson(new Session {session_id=Current.session_id});
            var req = UnityWebRequest.Post(Api+cmd,body,"application/json");
            req.timeout = entering ? 75 : 12;
            req.redirectLimit = 0;
            if (!entering) req.SetRequestHeader("Authorization","Bearer "+token);
            string raw;
            long code;
            try {
                yield return req.SendWebRequest();
                code = req.responseCode;
                raw = req.downloadHandler.text;
            } finally { req.Dispose(); }
            Snapshot next = null;
            try { next = JsonUtility.FromJson<Snapshot>(raw); } catch (ArgumentException) {}
            if (!entering && (code==0 || code>=500 || code==429)) {
                Failed?.Invoke("Reconnecting");
                yield return new WaitForSecondsRealtime(code==429 ? 60 : 2);
                continue; // Preserve event ID on retry.
            }
            if (reporting) queue.Dequeue();
            if (code!=200 || next==null || String.IsNullOrEmpty(next.session_id)) {
                bool fatal = !reporting || code==401 || code==403 || code==404;
                if (fatal) { token=null; active=false; Current=null; }
                Failed?.Invoke(next?.error ?? "Server unavailable");
                if (fatal) yield break;
                poll=0;
                continue;
            }
            if (entering) {
                token=JsonUtility.FromJson<Ticket>(raw).token;
                login=null;
                if (String.IsNullOrEmpty(token)) { active=false; Failed?.Invoke("Missing token"); yield break; }
            }
            Current=next;
            received=Time.realtimeSinceStartup;
            poll=received+(Playing ? 4 : 2);
            bool ended=!Playing && next.status!="waiting";
            if (ended) { active=false; token=null; }
            Changed?.Invoke(next);
            if (ended) yield break;
        }
    }
    void OnDisable() {
        StopAllCoroutines();
        active=false;
        queue.Clear();
        token=null;
        Current=null;
    }
}
